import { Router } from 'express';
import FileModel from '../models/fileModel.js';
import { isAuthenticated } from '../middlewares/authMiddleware.js';
import QRModel from '../models/qrModel.js';
import { documentDelivery } from '../utils/documentDelivery.js';

const router = Router();

router.get('/:fileId', isAuthenticated, async (req, res) => {
    try {
        const { fileId } = req.params;
        const activeQR = await QRModel.findOne({ fileId, expiresAt: { $gt: new Date() }, consumedAt: { $exists: false } });
        if (!activeQR) {
            return res.status(410).json({ success: false, message: 'QR code is inactive or expired' });
        }
        res.set('Cache-Control', 'no-store');
        
        // Fetch file details from MongoDB
        const file = await FileModel.findById(fileId);
        if (!file) {
            return res.status(404).json({
                success: false,
                message: 'File not found'
            });
        }
        // Fetch bytes before consuming: a storage/network failure must not burn the link.
        const content = await documentDelivery.read(file.path, { publicId: file.PublicId });
        // Atomic claim: concurrent requests can fetch, but only one gets the document.
        const claimed = await QRModel.findOneAndUpdate({
            _id: activeQR._id,
            expiresAt: { $gt: new Date() },
            consumedAt: { $exists: false },
        }, { $set: { consumedAt: new Date() } }, { new: true });
        if (!claimed) {
            return res.status(410).json({ success: false, message: 'Document already accessed or QR expired' });
        }
        // Deliver the bytes, never a reusable public storage URL.
        res.set('Content-Type', file.mimetype);
        res.set('X-Document-Name', encodeURIComponent(file.filename));
        res.set('Access-Control-Expose-Headers', 'X-Document-Name');
        res.status(200).send(content);
    } catch (error) {
        console.error('Print route error:', error);
        res.status(error.code === 'DOCUMENT_STORAGE_UNAVAILABLE' ? 502 : 500).json({
            success: false,
            message: 'Error processing print request'
        });
    }
});

export default router;
