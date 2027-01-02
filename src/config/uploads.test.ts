import { describe, expect, it } from 'vitest';
import { tmpdir } from 'node:os';
import { getUploadConfig } from './uploads.js';

const production = {
  NODE_ENV: 'production', UPLOADS_ENABLED: 'true', UPLOAD_STORAGE: 's3',
  UPLOAD_S3_REGION: 'ca-central-1', UPLOAD_S3_BUCKET: 'synthetic-test-only'
};

describe('upload settings', () => {
  it('keeps existing deployments disabled without storage configuration', () => {
    expect(getUploadConfig({ NODE_ENV: 'production' })).toEqual({ enabled: false });
    expect(getUploadConfig({ UPLOADS_ENABLED: 'false', UPLOAD_STORAGE: 'local' })).toEqual({ enabled: false });
  });
  it('accepts explicit local development and S3 configuration', () => {
    expect(getUploadConfig(production)).toEqual({
      enabled: true, provider: 's3', region: 'ca-central-1', bucket: 'synthetic-test-only'
    });
    expect(getUploadConfig({
      NODE_ENV: 'development', UPLOADS_ENABLED: 'true', UPLOAD_STORAGE: 'local',
      UPLOAD_LOCAL_DIRECTORY: tmpdir()
    })).toMatchObject({ provider: 'local' });
  });
  it.each([
    { UPLOADS_ENABLED: 'yes' }, { UPLOAD_STORAGE: '' }, { UPLOAD_S3_BUCKET: '' },
    { UPLOAD_STORAGE: 'local', UPLOAD_LOCAL_DIRECTORY: tmpdir() }, { UPLOAD_S3_REGION: '' },
    { UPLOAD_S3_BUCKET: 'unsafe.example' }, { UPLOAD_S3_REGION: 'https://invalid' },
    { AWS_ENDPOINT_URL_S3: 'http://invalid' }
  ])('rejects unsafe or incomplete production configuration %#', overrides => {
    expect(() => getUploadConfig({ ...production, ...overrides })).toThrow();
  });
});
