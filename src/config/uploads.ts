import { isAbsolute } from 'node:path';

export function getClamAvPort(env: NodeJS.ProcessEnv = process.env) {
  const value = env.CLAMAV_PORT ?? '3310';
  if (!/^\d{1,5}$/.test(value) || Number(value) < 1 || Number(value) > 65535) {
    throw new Error('Invalid CLAMAV_PORT.');
  }
  return Number(value);
}

export type UploadConfig =
  | { enabled: false }
  | { enabled: true; provider: 'local'; directory: string }
  | { enabled: true; provider: 's3'; region: string; bucket: string };

export function getUploadConfig(env: NodeJS.ProcessEnv = process.env): UploadConfig {
  const enabled = env.UPLOADS_ENABLED ?? 'false';
  if (enabled === 'false') return { enabled: false };
  if (enabled !== 'true') throw new Error('Invalid UPLOADS_ENABLED flag.');
  if (env.UPLOAD_STORAGE === 'local') {
    const directory = env.UPLOAD_LOCAL_DIRECTORY;
    if (!['development', 'test'].includes(env.NODE_ENV ?? 'development') ||
        !directory || !isAbsolute(directory)) {
      throw new Error('Local uploads require development or test and an absolute private directory.');
    }
    return { enabled: true, provider: 'local', directory };
  }
  const region = env.UPLOAD_S3_REGION;
  const bucket = env.UPLOAD_S3_BUCKET;
  if (env.UPLOAD_STORAGE !== 's3' || !region || !/^[a-z]{2}(-[a-z]+)+-\d+$/.test(region) ||
      !bucket || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket) ||
      /^(xn--|sthree-|amzn-s3-demo-)|(-s3alias|--ol-s3|--x-s3|--table-s3)$/.test(bucket) ||
      env.AWS_ENDPOINT_URL || env.AWS_ENDPOINT_URL_S3) {
    throw new Error('Uploads require a valid S3 region and private bucket without endpoint overrides.');
  }
  return { enabled: true, provider: 's3', region, bucket };
}
