const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

export const documentDelivery = {
    async read(url) {
        const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
        if (!response.ok || !response.body) throw new Error('Document storage is unavailable');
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
