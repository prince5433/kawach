import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activateQRCode } from '../utils/qrExpiry.js';
import { generateQRCode } from '../controllers/qrcodeController.js';
import QRModel from '../models/qrModel.js';
import { v2 as cloudinary } from 'cloudinary';

test('QR generation produces a PNG data URL without an external upload', async (t) => {
    let saved;
    t.mock.method(QRModel.prototype, 'save', async function () { saved = this; return this; });
    t.mock.method(cloudinary.uploader, 'upload', () => { throw new Error('Must not upload QR'); });
    const png = await generateQRCode('507f1f77bcf86cd799439011', 'http://localhost:5173/print/test');
    assert.match(png, /^data:image\/png;base64,/);
    assert.equal(saved.qrCode, png);
    assert.equal(cloudinary.uploader.upload.mock.callCount(), 0);
});

test('first fetch creates a 20-second deadline using an atomic conditional update', async () => {
    const now = new Date('2026-12-07T12:00:00Z');
    const model = {
        async findOneAndUpdate(filter, update, options) {
            assert.deepEqual(filter, { fileId: 'file', expiresAt: { $exists: false } });
            assert.equal(options.new, true);
            return { expiresAt: update.$set.expiresAt };
        },
    };
    const qr = await activateQRCode(model, 'file', now);
    assert.equal(qr.expiresAt.getTime(), now.getTime() + 20000);
});

test('an existing deadline is preserved on a repeated fetch', async () => {
    const existing = { expiresAt: new Date('2026-12-07T12:00:20Z') };
    const model = { findOneAndUpdate: async () => null, findOne: async () => existing };
    assert.equal(await activateQRCode(model, 'file', new Date('2026-12-07T12:00:19Z')), existing);
});

test('an expired deadline cannot be renewed by fetching the QR again', async () => {
    const existing = { expiresAt: new Date('2026-12-07T12:00:20Z') };
    const model = { findOneAndUpdate: async () => null, findOne: async () => existing };
    const qr = await activateQRCode(model, 'file', new Date('2026-12-07T12:01:00Z'));
    assert.ok(qr.expiresAt < new Date('2026-12-07T12:01:00Z'));
});
