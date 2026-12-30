import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Ephemeral fallback secret keeps server boot safe when SESSION_SECRET isn't configured.
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const TOKEN_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
const PHOTO_TOKEN_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB

const SUPABASE_URL = (process.env.SUPABASE_URL || '').trim();
const SUPABASE_SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const SUPABASE_BUCKET = (process.env.SUPABASE_STORAGE_BUCKET || 'applicant-ids').trim();
const HAS_SUPABASE = Boolean(SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY);

const supabase: SupabaseClient | null = HAS_SUPABASE
  ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
  : null;

// Local fallback storage (used until Supabase env vars are provided)
const DATA_DIR = path.resolve(__dirname, '.data');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const LOCAL_DB_PATH = path.resolve(DATA_DIR, 'applicants.json');

type ApplicantStatus = 'Approved' | 'Processing' | 'Under Review' | 'Pending' | 'Rejected';

const ALLOWED_STATUSES: ReadonlySet<string> = new Set([
  'Approved',
  'Processing',
  'Under Review',
  'Pending',
  'Rejected',
]);

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OTP_REGEX = /^\d{6}$/;
const PASSPORT_REGEX = /^[A-Z0-9-]{3,30}$/;
const SAFE_UPLOAD_FILE_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/i;

interface ApplicantRecord {
  id: string;
  fullName: string;
  age: number;
  passportNumber: string;
  status: ApplicantStatus;
  otpCode: string;
  idPicturePath: string | null;
  idPictureMime: string | null;
  createdAt: string;
  updatedAt: string;
}

interface PublicApplicantView {
  id: string;
  fullName: string;
  age: number;
  passportNumber: string;
  status: ApplicantStatus;
  otpCode: string;
  idPictureUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

interface SessionPayload {
  sub: 'admin';
  jti: string;
  exp: number;
}

interface PhotoTokenPayload {
  file: string;
  exp: number;
}

interface RateBucket {
  count: number;
  resetAt: number;
}

const revokedTokenIds = new Set<string>();
const rateBuckets = new Map<string, RateBucket>();

function ensureLocalDirs(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

function readLocalApplicants(): ApplicantRecord[] {
  ensureLocalDirs();
  if (!fs.existsSync(LOCAL_DB_PATH)) return [];
  try {
    const raw = fs.readFileSync(LOCAL_DB_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalApplicants(records: ApplicantRecord[]): void {
  ensureLocalDirs();
  const tmpPath = `${LOCAL_DB_PATH}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(records, null, 2), 'utf8');
  fs.renameSync(tmpPath, LOCAL_DB_PATH);
}

function isInsideDir(baseDir: string, targetPath: string): boolean {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  return resolvedTarget.startsWith(resolvedBase + path.sep);
}

/* --------------------------------------------------------------------------
 * Constant-Time Password Verification & Signed Token Utilities
 * -------------------------------------------------------------------------- */
function verifyPlainPasswordConstantTime(input: string, expected: string): boolean {
  const inputHash = crypto.createHash('sha256').update(input, 'utf8').digest();
  const expectedHash = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(inputHash, expectedHash);
}

function signPayload(payload: object): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySignedToken<T extends { exp: number }>(token: string): T | null {
  if (!token || typeof token !== 'string') return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encoded || !sig || sig.includes('.')) return null;

  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as T;
    if (!parsed || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function createAdminToken(): string {
  const payload: SessionPayload = {
    sub: 'admin',
    jti: crypto.randomUUID(),
    exp: Date.now() + TOKEN_TTL_MS,
  };
  return signPayload(payload);
}

function createPhotoUrl(filePath: string | null): string | null {
  if (!filePath) return null;
  if (!SAFE_UPLOAD_FILE_REGEX.test(filePath)) return null;
  const token = signPayload({
    file: filePath,
    exp: Date.now() + PHOTO_TOKEN_TTL_MS,
  } satisfies PhotoTokenPayload);
  return `/api/applicants/photo?token=${encodeURIComponent(token)}`;
}

/* --------------------------------------------------------------------------
 * Rate Limiting Helper
 * -------------------------------------------------------------------------- */
function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || now >= bucket.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= maxRequests) {
    return false;
  }
  bucket.count += 1;
  return true;
}

function getClientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

/* --------------------------------------------------------------------------
 * Image Validation & Storage Helpers
 * -------------------------------------------------------------------------- */
interface ParsedImage {
  buffer: Buffer;
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
  ext: 'jpg' | 'png' | 'webp';
}

function parseAndValidateImageDataUrl(dataUrl: string): ParsedImage {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    throw new Error('ID picture must be a valid JPEG, PNG, or WebP image.');
  }

  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) {
    throw new Error('Only JPEG, PNG, and WebP images are supported.');
  }

  const mime = match[1] as 'image/jpeg' | 'image/png' | 'image/webp';
  const buffer = Buffer.from(match[2], 'base64');

  if (!buffer.length || buffer.length > MAX_IMAGE_BYTES) {
    throw new Error('ID picture must be smaller than 4 MB.');
  }

  // Verify magic bytes match claimed MIME type
  const isJpeg =
    buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;
  const isWebp =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';

  if (mime === 'image/jpeg' && !isJpeg) {
    throw new Error('Uploaded file content does not match JPEG format.');
  }
  if (mime === 'image/png' && !isPng) {
    throw new Error('Uploaded file content does not match PNG format.');
  }
  if (mime === 'image/webp' && !isWebp) {
    throw new Error('Uploaded file content does not match WebP format.');
  }

  const ext: 'jpg' | 'png' | 'webp' =
    mime === 'image/jpeg' ? 'jpg' : mime === 'image/png' ? 'png' : 'webp';

  return { buffer, mime, ext };
}

async function storeIdPicture(image: ParsedImage): Promise<{ path: string; mime: string }> {
  const filename = `${crypto.randomUUID()}.${image.ext}`;

  if (supabase) {
    const { error } = await supabase.storage
      .from(SUPABASE_BUCKET)
      .upload(filename, image.buffer, {
        contentType: image.mime,
        upsert: false,
      });
    if (error) {
      throw new Error('Failed to upload ID picture to storage.', { cause: error });
    }
    return { path: filename, mime: image.mime };
  }

  ensureLocalDirs();
  const destPath = path.resolve(UPLOADS_DIR, filename);
  if (!isInsideDir(UPLOADS_DIR, destPath)) {
    throw new Error('Invalid upload destination path.');
  }
  fs.writeFileSync(destPath, image.buffer);
  return { path: filename, mime: image.mime };
}

async function deleteIdPicture(storagePath: string | null): Promise<void> {
  if (!storagePath || !SAFE_UPLOAD_FILE_REGEX.test(storagePath)) return;

  if (supabase) {
    await supabase.storage.from(SUPABASE_BUCKET).remove([storagePath]).catch(() => undefined);
    return;
  }

  const destPath = path.resolve(UPLOADS_DIR, storagePath);
  if (isInsideDir(UPLOADS_DIR, destPath) && fs.existsSync(destPath)) {
    fs.unlinkSync(destPath);
  }
}

async function resolveIdPictureUrl(storagePath: string | null): Promise<string | null> {
  if (!storagePath) return null;
  if (!SAFE_UPLOAD_FILE_REGEX.test(storagePath)) return null;

  if (supabase) {
    const { data, error } = await supabase.storage
      .from(SUPABASE_BUCKET)
      .createSignedUrl(storagePath, 300);
    if (!error && data?.signedUrl) {
      return data.signedUrl;
    }
    // Fallback if bucket is public or signing fails temporarily
    const publicData = supabase.storage.from(SUPABASE_BUCKET).getPublicUrl(storagePath);
    return publicData.data?.publicUrl || null;
  }

  return createPhotoUrl(storagePath);
}

/* --------------------------------------------------------------------------
 * Admin Credential (strictly from server ADMIN_PASSWORD secret)
 * -------------------------------------------------------------------------- */
function getEnvAdminPassword(): string | null {
  const pw = process.env.ADMIN_PASSWORD;
  return pw && pw.trim().length > 0 ? pw.trim() : null;
}

/* --------------------------------------------------------------------------
 * Applicant Repository Layer (Supabase or Local Fallback)
 * -------------------------------------------------------------------------- */
interface DbApplicantRow {
  id: string;
  full_name: string;
  age: number;
  passport_number: string;
  status: string;
  otp_code: string;
  id_picture_path: string | null;
  id_picture_mime: string | null;
  created_at: string;
  updated_at: string;
}

function mapSupabaseRow(row: DbApplicantRow): ApplicantRecord {
  const status = ALLOWED_STATUSES.has(row.status)
    ? (row.status as ApplicantStatus)
    : 'Processing';
  return {
    id: row.id,
    fullName: row.full_name,
    age: row.age,
    passportNumber: row.passport_number,
    status,
    otpCode: row.otp_code,
    idPicturePath: row.id_picture_path,
    idPictureMime: row.id_picture_mime,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function toPublicView(record: ApplicantRecord): Promise<PublicApplicantView> {
  const idPictureUrl = await resolveIdPictureUrl(record.idPicturePath);
  return {
    id: record.id,
    fullName: record.fullName,
    age: record.age,
    passportNumber: record.passportNumber,
    status: record.status,
    otpCode: record.otpCode,
    idPictureUrl,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

function generateSixDigitOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

async function listAllApplicants(): Promise<ApplicantRecord[]> {
  if (supabase) {
    const { data, error } = await supabase
      .from('visa_applicants')
      .select(
        'id, full_name, age, passport_number, status, otp_code, id_picture_path, id_picture_mime, created_at, updated_at'
      )
      .order('created_at', { ascending: false });
    if (error) {
      throw new Error('Could not load applicant records.', { cause: error });
    }
    return (data || []).map((row) => mapSupabaseRow(row as DbApplicantRow));
  }

  return readLocalApplicants().sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

async function findApplicantByOtp(otp: string): Promise<ApplicantRecord | null> {
  if (supabase) {
    const { data, error } = await supabase
      .from('visa_applicants')
      .select(
        'id, full_name, age, passport_number, status, otp_code, id_picture_path, id_picture_mime, created_at, updated_at'
      )
      .eq('otp_code', otp)
      .maybeSingle();
    if (error) {
      throw new Error('Unable to look up applicant record.', { cause: error });
    }
    return data ? mapSupabaseRow(data as DbApplicantRow) : null;
  }

  const all = readLocalApplicants();
  return all.find((item) => item.otpCode === otp) || null;
}

async function createApplicantRecord(input: {
  fullName: string;
  age: number;
  passportNumber: string;
  status: ApplicantStatus;
  idPicturePath: string | null;
  idPictureMime: string | null;
}): Promise<ApplicantRecord> {
  if (supabase) {
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const otpCode = generateSixDigitOtp();
      const { data, error } = await supabase
        .from('visa_applicants')
        .insert({
          full_name: input.fullName,
          age: input.age,
          passport_number: input.passportNumber,
          status: input.status,
          otp_code: otpCode,
          id_picture_path: input.idPicturePath,
          id_picture_mime: input.idPictureMime,
        })
        .select(
          'id, full_name, age, passport_number, status, otp_code, id_picture_path, id_picture_mime, created_at, updated_at'
        )
        .single();

      if (!error && data) {
        return mapSupabaseRow(data as DbApplicantRow);
      }
      if (error && error.code === '23505') {
        continue; // Retry OTP collision
      }
      throw new Error('Could not save applicant record.', { cause: error });
    }
    throw new Error('Could not generate a unique OTP code. Please try again.');
  }

  const all = readLocalApplicants();
  const existingOtps = new Set(all.map((r) => r.otpCode));
  let otpCode = generateSixDigitOtp();
  for (let i = 0; i < 20 && existingOtps.has(otpCode); i += 1) {
    otpCode = generateSixDigitOtp();
  }
  if (existingOtps.has(otpCode)) {
    throw new Error('Could not generate a unique OTP code. Please try again.');
  }

  const now = new Date().toISOString();
  const record: ApplicantRecord = {
    id: crypto.randomUUID(),
    fullName: input.fullName,
    age: input.age,
    passportNumber: input.passportNumber,
    status: input.status,
    otpCode,
    idPicturePath: input.idPicturePath,
    idPictureMime: input.idPictureMime,
    createdAt: now,
    updatedAt: now,
  };
  all.unshift(record);
  writeLocalApplicants(all);
  return record;
}

async function regenerateOtpForApplicant(id: string): Promise<ApplicantRecord | null> {
  if (supabase) {
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const otpCode = generateSixDigitOtp();
      const { data, error } = await supabase
        .from('visa_applicants')
        .update({ otp_code: otpCode })
        .eq('id', id)
        .select(
          'id, full_name, age, passport_number, status, otp_code, id_picture_path, id_picture_mime, created_at, updated_at'
        )
        .maybeSingle();

      if (error && error.code === '23505') {
        continue;
      }
      if (error) {
        throw new Error('Could not regenerate OTP.', { cause: error });
      }
      return data ? mapSupabaseRow(data as DbApplicantRow) : null;
    }
    throw new Error('Could not generate a unique OTP code.');
  }

  const all = readLocalApplicants();
  const target = all.find((item) => item.id === id);
  if (!target) return null;

  const existingOtps = new Set(all.filter((r) => r.id !== id).map((r) => r.otpCode));
  let otpCode = generateSixDigitOtp();
  for (let i = 0; i < 20 && existingOtps.has(otpCode); i += 1) {
    otpCode = generateSixDigitOtp();
  }
  target.otpCode = otpCode;
  target.updatedAt = new Date().toISOString();
  writeLocalApplicants(all);
  return target;
}

async function deleteApplicantById(id: string): Promise<ApplicantRecord | null> {
  if (supabase) {
    const { data, error } = await supabase
      .from('visa_applicants')
      .delete()
      .eq('id', id)
      .select(
        'id, full_name, age, passport_number, status, otp_code, id_picture_path, id_picture_mime, created_at, updated_at'
      )
      .maybeSingle();
    if (error) {
      throw new Error('Could not delete applicant record.', { cause: error });
    }
    if (!data) return null;
    const mapped = mapSupabaseRow(data as DbApplicantRow);
    await deleteIdPicture(mapped.idPicturePath);
    return mapped;
  }

  const all = readLocalApplicants();
  const idx = all.findIndex((item) => item.id === id);
  if (idx === -1) return null;
  const [removed] = all.splice(idx, 1);
  writeLocalApplicants(all);
  await deleteIdPicture(removed.idPicturePath);
  return removed;
}

/* --------------------------------------------------------------------------
 * Auth Middleware
 * -------------------------------------------------------------------------- */
function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const payload = verifySignedToken<SessionPayload>(token);
  if (!payload || payload.sub !== 'admin' || revokedTokenIds.has(payload.jti)) {
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }
  next();
}

/* --------------------------------------------------------------------------
 * Express App Setup
 * -------------------------------------------------------------------------- */
async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '7mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Admin auth status
  app.get('/api/admin/status', (_req, res) => {
    const envPassword = getEnvAdminPassword();
    res.json({
      configured: Boolean(envPassword),
      storageProvider: HAS_SUPABASE ? 'supabase' : 'local',
    });
  });

  // Admin login (verifies strictly against ADMIN_PASSWORD secret)
  app.post('/api/admin/login', (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`login:${ip}`, 15, 15 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many login attempts. Please wait 15 minutes.' });
      return;
    }

    const envPassword = getEnvAdminPassword();
    if (!envPassword) {
      res.status(503).json({ error: 'ADMIN_PASSWORD is not configured in server secrets.' });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      res.status(400).json({ error: 'Please enter the admin password.' });
      return;
    }

    if (!verifyPlainPasswordConstantTime(password, envPassword)) {
      res.status(401).json({ error: 'Invalid password.' });
      return;
    }

    const token = createAdminToken();
    res.json({ token });
  });

  app.post('/api/admin/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      const payload = verifySignedToken<SessionPayload>(token);
      if (payload?.jti) {
        revokedTokenIds.add(payload.jti);
      }
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/session', requireAdmin, (_req, res) => {
    res.json({ authenticated: true });
  });

  // Protected: List applicants
  app.get('/api/admin/applicants', requireAdmin, async (req, res) => {
    try {
      const query = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
      const records = await listAllApplicants();
      const filtered = query
        ? records.filter(
            (r) =>
              r.fullName.toLowerCase().includes(query) ||
              r.passportNumber.toLowerCase().includes(query) ||
              r.otpCode.includes(query)
          )
        : records;

      const applicants = await Promise.all(filtered.map((item) => toPublicView(item)));
      res.json({ applicants });
    } catch {
      res.status(500).json({ error: 'Could not load visa applicants.' });
    }
  });

  // Protected: Create applicant + generate random unique 6-digit OTP
  app.post('/api/admin/applicants', requireAdmin, async (req, res) => {
    try {
      const rawName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
      const rawAge = Number(req.body?.age);
      const rawPassport =
        typeof req.body?.passportNumber === 'string'
          ? req.body.passportNumber.trim().toUpperCase()
          : '';
      const rawStatus =
        typeof req.body?.status === 'string' ? req.body.status.trim() : 'Approved';
      const rawPhoto =
        typeof req.body?.idPictureDataUrl === 'string' && req.body.idPictureDataUrl.trim()
          ? req.body.idPictureDataUrl.trim()
          : null;

      if (rawName.length < 2 || rawName.length > 120) {
        res.status(400).json({ error: 'Full name must be between 2 and 120 characters.' });
        return;
      }
      if (!Number.isInteger(rawAge) || rawAge < 1 || rawAge > 120) {
        res.status(400).json({ error: 'Age must be a whole number between 1 and 120.' });
        return;
      }
      if (!PASSPORT_REGEX.test(rawPassport)) {
        res.status(400).json({
          error: 'Passport number must be 3–30 letters, numbers, or hyphens.',
        });
        return;
      }

      const status: ApplicantStatus = ALLOWED_STATUSES.has(rawStatus)
        ? (rawStatus as ApplicantStatus)
        : 'Approved';

      let storedPhoto: { path: string; mime: string } | null = null;
      if (rawPhoto) {
        try {
          const parsed = parseAndValidateImageDataUrl(rawPhoto);
          storedPhoto = await storeIdPicture(parsed);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Invalid ID picture.';
          res.status(400).json({ error: msg });
          return;
        }
      }

      let record: ApplicantRecord;
      try {
        record = await createApplicantRecord({
          fullName: rawName,
          age: rawAge,
          passportNumber: rawPassport,
          status,
          idPicturePath: storedPhoto?.path || null,
          idPictureMime: storedPhoto?.mime || null,
        });
      } catch (err) {
        if (storedPhoto) {
          await deleteIdPicture(storedPhoto.path);
        }
        throw err;
      }

      const applicant = await toPublicView(record);
      res.status(201).json({ applicant });
    } catch {
      res.status(500).json({ error: 'Could not save applicant record.' });
    }
  });

  // Protected: Regenerate OTP
  app.post('/api/admin/applicants/:id/regenerate-otp', requireAdmin, async (req, res) => {
    try {
      const id = String(req.params.id || '');
      if (!UUID_REGEX.test(id)) {
        res.status(400).json({ error: 'Invalid applicant ID.' });
        return;
      }
      const updated = await regenerateOtpForApplicant(id);
      if (!updated) {
        res.status(404).json({ error: 'Applicant not found.' });
        return;
      }
      const applicant = await toPublicView(updated);
      res.json({ applicant });
    } catch {
      res.status(500).json({ error: 'Could not regenerate OTP.' });
    }
  });

  // Protected: Delete applicant
  app.delete('/api/admin/applicants/:id', requireAdmin, async (req, res) => {
    try {
      const id = String(req.params.id || '');
      if (!UUID_REGEX.test(id)) {
        res.status(400).json({ error: 'Invalid applicant ID.' });
        return;
      }
      const removed = await deleteApplicantById(id);
      if (!removed) {
        res.status(404).json({ error: 'Applicant not found.' });
        return;
      }
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Could not delete applicant record.' });
    }
  });

  // Public: Signed photo delivery for local fallback mode
  app.get('/api/applicants/photo', (req, res) => {
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const payload = verifySignedToken<PhotoTokenPayload>(token);
    if (!payload || !SAFE_UPLOAD_FILE_REGEX.test(payload.file)) {
      res.status(403).json({ error: 'Image link expired or invalid.' });
      return;
    }

    const filePath = path.resolve(UPLOADS_DIR, payload.file);
    if (!isInsideDir(UPLOADS_DIR, filePath) || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Image not found.' });
      return;
    }

    res.setHeader('Cache-Control', 'private, max-age=300');
    res.sendFile(filePath);
  });

  // Public: Home page OTP lookup
  app.post('/api/otp/verify', async (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`otp:${ip}`, 30, 15 * 60 * 1000)) {
      res.status(429).json({
        error: 'Too many OTP lookup attempts. Please wait a few minutes and try again.',
      });
      return;
    }

    try {
      const otp = typeof req.body?.otp === 'string' ? req.body.otp.trim() : '';
      if (!OTP_REGEX.test(otp)) {
        res.status(400).json({ error: 'Please enter a valid 6-digit numeric OTP code.' });
        return;
      }

      const record = await findApplicantByOtp(otp);
      if (!record) {
        res.status(404).json({
          error: 'No applicant record matches this 6-digit OTP code. Please verify the code and try again.',
        });
        return;
      }

      const applicant = await toPublicView(record);
      res.json({
        found: true,
        applicant: {
          fullName: applicant.fullName,
          age: applicant.age,
          passportNumber: applicant.passportNumber,
          status: applicant.status,
          otpCode: applicant.otpCode,
          idPictureUrl: applicant.idPictureUrl,
          createdAt: applicant.createdAt,
        },
      });
    } catch {
      res.status(500).json({ error: 'Unable to verify OTP right now. Please try again.' });
    }
  });

  // Frontend serving
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'mpa',
    });

    // Clean /admin route rewrite for Vite dev middleware
    app.get(['/admin', '/admin/'], async (req, res, next) => {
      try {
        const htmlPath = path.resolve(__dirname, 'admin.html');
        const template = fs.readFileSync(htmlPath, 'utf8');
        const html = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).setHeader('Content-Type', 'text/html').end(html);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(['/admin', '/admin/'], (_req, res) => {
      res.sendFile(path.resolve(distDir, 'admin.html'));
    });
    app.get('/', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Portal server running on http://0.0.0.0:${PORT} (storage: ${
        HAS_SUPABASE ? 'Supabase' : 'local fallback'
      })`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
