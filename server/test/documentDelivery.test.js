import { test } from 'node:test';
import assert from 'node:assert/strict';
import { v2 as cloudinary } from 'cloudinary';
import { documentDelivery } from '../utils/documentDelivery.js';

test('blocked Cloudinary CDN delivery uses a signed server-side download', async t => {
    const cloud = 'test-cloud';
    t.mock.method(cloudinary, 'config', () => ({ cloud_name: cloud }));
    t.mock.method(cloudinary.utils, 'private_download_url', (id, format, options) => {
        assert.equal(id, 'uploads/sample.pdf');
        assert.equal(format, 'pdf');
        assert.equal(options.type, 'upload');
        assert.equal(options.resource_type, 'image');
        return 'https://api.cloudinary.com/signed-test-download';
    });
    const urls = [];
    t.mock.method(globalThis, 'fetch', async url => {
        urls.push(url);
        return urls.length === 1 ? new Response('denied', { status: 401 })
            : new Response('%PDF-test');
    });
    const bytes = await documentDelivery.read(`https://res.cloudinary.com/${cloud}/image/upload/v1/uploads/sample.pdf.pdf`, {
        publicId: 'uploads/sample.pdf',
    });
    assert.equal(bytes.toString(), '%PDF-test');
    assert.equal(urls[1], 'https://api.cloudinary.com/signed-test-download');
});

test('failed storage downloads report a storage error', async t => {
    t.mock.method(globalThis, 'fetch', async () => new Response('missing', { status: 404 }));
    await assert.rejects(documentDelivery.read('https://storage.test/missing'), {
        code: 'DOCUMENT_STORAGE_UNAVAILABLE',
    });
});
