import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import jwt from 'jsonwebtoken';
import fileRoutes from '../routes/fileRoutes.js';
import printRoutes from '../routes/printRoutes.js';
import FileModel from '../models/fileModel.js';
import QRModel from '../models/qrModel.js';
import upload from '../middlewares/multer.js';
import authRoutes from '../routes/authRoutes.js';
import userModel from '../models/userModel.js';
import { documentDelivery } from '../utils/documentDelivery.js';
import { hashPassword } from '../helper/authHelper.js';
import { loginController } from '../controllers/authController.js';

const id = '507f1f77bcf86cd799439011';

test('wrong passwords return a clear message with HTTP 401', async t => {
    const password = await hashPassword('correct-password');
    t.mock.method(userModel, 'findOne', async () => ({ _id: id, password }));
    let status;
    let body;
    const response = {
        status(value) { status = value; return this; },
        send(value) { body = value; },
    };
    await loginController({ body: { email: 'owner@example.com', password: 'wrong-password' } }, response);
    assert.equal(status, 401);
    assert.equal(body.message, 'Wrong password. Please try again.');
    assert.equal(body.success, false);
});
async function api(t) {
    const oldSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'test-only-secret';
    const app = express();
    app.use('/auth', authRoutes);
    app.use('/file', fileRoutes);
    app.use('/print', printRoutes);
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => {
        server.closeAllConnections();
        server.close();
        if (oldSecret === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = oldSecret;
    });
    return {
        url: `http://127.0.0.1:${server.address().port}`,
        headers: { Authorization: 'Bearer ' + jwt.sign({ _id: id }, process.env.JWT_SECRET) },
    };
}

test('upload network failures return useful JSON instead of an HTML 500', async (t) => {
    const { url, headers } = await api(t);
    t.mock.method(upload.storage, '_handleFile', (req, file, callback) => {
        file.stream.resume();
        callback(Object.assign(new Error('write ECONNRESET'), { code: 'ECONNRESET' }));
    });
    const form = new FormData();
    form.append('file', new Blob(['sample']), 'sample.png');
    const response = await fetch(url + '/file/upload', { method: 'POST', headers, body: form });
    assert.equal(response.status, 502);
    assert.match(response.headers.get('content-type'), /application\/json/);
    assert.match((await response.json()).message, /Cloud upload failed/);
});

test('expired QR requests are rejected without returning a QR image', async (t) => {
    const { url, headers } = await api(t);
    t.mock.method(FileModel, 'findOne', async () => ({ _id: id }));
    t.mock.method(QRModel, 'findOneAndUpdate', async () => null);
    t.mock.method(QRModel, 'findOne', async () => ({ qrCode: 'secret-image', expiresAt: new Date(Date.now() - 1) }));
    const response = await fetch(url + '/file/qrcode/' + id, { headers });
    assert.equal(response.status, 410);
    assert.equal((await response.json()).qrCode, undefined);
});

test('print rejects expired QR links even if the file still exists', async (t) => {
    const { url, headers } = await api(t);
    t.mock.method(QRModel, 'findOne', async (filter) => {
        assert.equal(filter.fileId, id);
        assert.ok(filter.expiresAt.$gt instanceof Date);
        return null;
    });
    t.mock.method(FileModel, 'findById', async () => { throw new Error('Must not fetch expired file'); });
    const response = await fetch(url + '/print/' + id, { headers });
    assert.equal(response.status, 410);
    assert.equal(FileModel.findById.mock.callCount(), 0);
});

test('session restoration returns safe user fields after verifying the JWT', async (t) => {
    const { url, headers } = await api(t);
    t.mock.method(userModel, 'findById', (userId) => {
        assert.equal(userId, id);
        return { select: async fields => {
            assert.equal(fields, '_id name email phone');
            return { _id: id, name: 'Owner', email: 'owner@example.com' };
        } };
    });
    const response = await fetch(url + '/auth/me', { headers });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal((await response.json()).user.email, 'owner@example.com');
});

test('only one of eight simultaneous print requests receives document bytes', async (t) => {
    const { url, headers } = await api(t);
    t.mock.method(QRModel, 'findOne', async () => ({ _id: id, expiresAt: new Date(Date.now() + 20000) }));
    t.mock.method(FileModel, 'findById', async () => ({ path: 'https://storage.test/file', filename: 'sample.png', mimetype: 'image/png' }));
    t.mock.method(documentDelivery, 'read', async () => Buffer.from('test-image-bytes'));
    let used = false;
    t.mock.method(QRModel, 'findOneAndUpdate', async (filter, update) => {
        assert.equal(filter._id, id);
        assert.deepEqual(filter.consumedAt, { $exists: false });
        assert.ok(filter.expiresAt.$gt instanceof Date);
        assert.ok(update.$set.consumedAt instanceof Date);
        if (used) return null;
        used = true;
        return { consumedAt: update.$set.consumedAt };
    });
    const responses = await Promise.all(Array.from({ length: 8 }, () => fetch(url + '/print/' + id, { headers })));
    assert.equal(responses.filter(r => r.status === 200).length, 1);
    assert.equal(responses.filter(r => r.status === 410).length, 7);
    const winner = responses.find(r => r.status === 200);
    assert.equal(winner.headers.get('content-type'), 'image/png');
    assert.equal(winner.headers.get('cache-control'), 'no-store');
    assert.equal(await winner.text(), 'test-image-bytes');
    const replay = await fetch(url + '/print/' + id, { headers });
    assert.equal(replay.status, 410);
});

test('storage failure does not consume the QR and a later attempt can succeed', async (t) => {
    const { url, headers } = await api(t);
    t.mock.method(QRModel, 'findOne', async () => ({ _id: id, expiresAt: new Date(Date.now() + 20000) }));
    t.mock.method(FileModel, 'findById', async () => ({ path: 'https://storage.test/file', filename: 'sample.png', mimetype: 'image/png' }));
    let failed = false;
    t.mock.method(documentDelivery, 'read', async () => {
        if (!failed) { failed = true; throw new Error('Storage timeout'); }
        return Buffer.from('sample');
    });
    t.mock.method(QRModel, 'findOneAndUpdate', async () => ({ consumedAt: new Date() }));
    assert.equal((await fetch(url + '/print/' + id, { headers })).status, 500);
    assert.equal(QRModel.findOneAndUpdate.mock.callCount(), 0);
    assert.equal((await fetch(url + '/print/' + id, { headers })).status, 200);
    assert.equal(QRModel.findOneAndUpdate.mock.callCount(), 1);
});

test('owner status reports access without returning document bytes or URLs', async (t) => {
    const { url, headers } = await api(t);
    t.mock.method(FileModel, 'findOne', async filter => {
        assert.equal(filter.user, id);
        assert.equal(filter._id, id);
        return { _id: id };
    });
    t.mock.method(QRModel, 'findOne', async () => ({ consumedAt: new Date() }));
    const response = await fetch(url + '/file/status/' + id, { headers });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { success: true, status: 'accessed' });
});
