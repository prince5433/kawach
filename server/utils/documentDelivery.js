import { v2 as cloudinary } from 'cloudinary';

const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

export const documentDelivery = {
    async read(url, { publicId } = {}) {
        let response = await fetch(url, { signal: AbortSignal.timeout(15000) });
        // Download originals through the authenticated API when CDN delivery is blocked.
        // Keep this signed URL on the server; clients only receive document bytes.
        if (!response.ok && publicId) {
            await response.body?.cancel();
            const asset = new URL(url);
            const parts = asset.pathname.split('/');
            if (asset.hostname === 'res.cloudinary.com' && parts[1] === cloudinary.config().cloud_name) {
                const format = parts[2] === 'raw' ? undefined : asset.pathname.split('.').pop();
                const downloadUrl = cloudinary.utils.private_download_url(publicId, format, {
                    resource_type: parts[2], type: parts[3],
                    expires_at: Math.floor(Date.now() / 1000) + 60,
                });
                response = await fetch(downloadUrl, { signal: AbortSignal.timeout(15000) });
            }
        }
        if (!response.ok || !response.body) {
            await response.body?.cancel();
            const error = new Error('Document storage is unavailable');
            error.code = 'DOCUMENT_STORAGE_UNAVAILABLE';
            throw error;
        }
        const chunks = [];
        let size = 0;
        for await (const chunk of response.body) {
            size += chunk.length;
            if (size > MAX_DOCUMENT_BYTES) throw new Error('Document exceeds the upload limit');
            chunks.push(chunk);
        }
        if (!size) throw new Error('Document is empty');
        return Buffer.concat(chunks);
    },
};
