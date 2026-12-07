import { Router } from 'express';
import { isAuthenticated } from '../middlewares/authMiddleware.js';
import upload from '../middlewares/multer.js';
import QRModel from '../models/qrModel.js';
import { generateQRCode } from '../controllers/qrcodeController.js';
import FileModel from '../models/fileModel.js';
import {  deleteFileFromCloudinary } from '../utils/cloudinary.js';
import dotenv from 'dotenv';
import { activateQRCode } from '../utils/qrExpiry.js';

dotenv.config();

const router = Router();

// File Upload Route
router.post('/upload', isAuthenticated, upload.single('file'), async (req, res) => {
    try {
        console.log('Request reached file upload route');
        // This line logs the ID of the currently authenticated user to the console, 
        // using optional chaining (?.) to avoid errors if req.user is null or undefined.
        console.log('User ID:', req.user?._id);
        
        if (!req.file) {
            return res.status(400).send({
                success: false,
                message: "No file uploaded"
            });
        }

        // Create database entry with Cloudinary URL and public ID
        const newFile = new FileModel({
            filename: req.file.originalname,
            path: req.file.path, // Cloudinary URL from multer-storage-cloudinary
            mimetype: req.file.mimetype,
            size: req.file.size,
            user: req.user._id,
            PublicId: req.file.filename // Public ID from multer-storage-cloudinary
        });

        await newFile.save();

        // Generate QR Code for the file URL
        await generateQRCode(newFile._id, `${process.env.FRONTEND_URL}/print/${newFile._id}`);

        res.status(200).send({
            success: true,
            message: "File uploaded successfully",
            fileId: newFile._id,
            fileUrl: req.file.path
        });
    } catch (error) {
        console.error('Upload error:', error);
        res.status(500).send({
            success: false,
            message: "Error uploading file",
            error: error.message
        });
    }
});


// QR Code Fetch Route
router.get('/qrcode/:fileId', isAuthenticated, async (req, res) => {
    try {
        const { fileId } = req.params;
        const userId = req.user._id; // Get user ID from auth middleware

        // First verify if the file belongs to the user
        const file = await FileModel.findOne({ 
            _id: fileId,
            user: userId 
        });
        
        if (!file) {
            return res.status(404).send({ 
                success: false, 
                message: 'File not found or unauthorized' 
            });
        }

        // Get the QR code for this specific file
        const qrCode = await activateQRCode(QRModel, file._id);
        if (!qrCode) {
            return res.status(404).send({
                success: false,
                message: 'QR code not found for this file'
            });
        }
        const now = new Date();
        if (qrCode.consumedAt) {
            return res.status(410).send({ success: false, status: 'accessed', message: 'Document already accessed. Upload again to share a new copy.' });
        }
        if (qrCode.expiresAt <= now) {
            return res.status(410).send({ success: false, message: 'QR code has expired. Upload the document again.' });
        }
        res.set('Cache-Control', 'no-store');
        res.status(200).send({
            success: true,
            qrCode: qrCode.qrCode,
            printUrl: qrCode.fileUrl,
            fileName: file.filename,
            uploadDate: file.uploadDate,
            expiresAt: qrCode.expiresAt,
            serverTime: now
        });
    } catch (error) {
        console.error('QR Code fetch error:', error);
        res.status(500).send({
            success: false,
            message: 'Error fetching QR code',
            error: error.message
        });
    }
});

// Lightweight owner-only status for keeping the QR screen in sync across devices.
router.get('/status/:fileId', isAuthenticated, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
        const file = await FileModel.findOne({ _id: req.params.fileId, user: req.user._id });
        if (!file) return res.status(404).json({ message: 'File unavailable or unauthorized' });
        const qr = await QRModel.findOne({ fileId: file._id });
        if (!qr) return res.status(404).json({ message: 'QR unavailable' });
        const status = qr.consumedAt ? 'accessed'
            : qr.expiresAt && qr.expiresAt <= new Date() ? 'expired' : 'active';
        res.json({ success: true, status });
    } catch {
        res.status(500).json({ message: 'Unable to check document status' });
    }
});

// Delete File Route
router.delete('/delete/:fileId', isAuthenticated, async (req, res) => {
    try {
        console.log("Delete request received for fileId:", req.params.fileId);
        const { fileId } = req.params;
        const userId = req.user._id;

        // Find the file and verify ownership
        const file = await FileModel.findOne({ 
            _id: fileId,
            user: userId 
        });

        if (!file) {
            console.log("File not found or unauthorized");
            return res.status(404).send({
                success: false,
                message: 'File not found or unauthorized'
            });
        }

        console.log("Found file:", file);

        // Disable access before waiting for the cloud deletion request.
        await QRModel.updateMany({ fileId: file._id }, { $set: { expiresAt: new Date() } });

        // Delete from Cloudinary using publicid
        if (file.PublicId) {
            console.log("Attempting to delete from Cloudinary with PublicId:", file.PublicId);
            try {
                const result = await deleteFileFromCloudinary(file.PublicId);
                if (!result.success) {
                    return res.status(502).send({ success: false, message: 'QR expired, but cloud deletion failed. Please retry.' });
                }
                console.log("Successfully deleted from Cloudinary");
            } catch (cloudinaryError) {
                console.error("Cloudinary deletion error:", cloudinaryError);
                return res.status(502).send({ success: false, message: 'Cloud deletion failed. Please retry.' });
            }
        }

        // Delete QR code if exists
        const deletedQR = await QRModel.findOneAndDelete({ fileId: file._id });
        console.log("QR code deletion result:", deletedQR ? "Deleted" : "Not found");

        // Delete file document
        await FileModel.findByIdAndDelete(fileId);
        console.log("File document deleted from database");

        res.status(200).send({
            success: true,
            accessed: Boolean(deletedQR?.consumedAt),
            message: 'File deleted successfully'
        });
    } catch (error) {
        console.error('Delete error:', error);
        res.status(500).send({
            success: false,
            message: 'Error deleting file',
            error: error.message
        });
    }
});

// Multer/Cloudinary failures occur before the upload route's try/catch.
router.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ success: false, message: 'Maximum file size is 10 MB' });
    }
    console.error('File upload failed:', error.code || error.name || 'Cloudinary error');
    const timeout = error.code === 'ETIMEDOUT' || error.http_code === 499;
    res.status(timeout ? 504 : 502).json({ success: false,
        message: timeout ? 'Cloud upload timed out. Please retry on a stable connection.'
            : 'Cloud upload failed. Please check your connection and retry.' });
});

export default router;


/*
Client Upload
     ↓
Express Route (/upload endpoint)
     ↓
upload.single('file') middleware
     ↓
CloudinaryStorage processes file
     ↓
File saved to Cloudinary
     ↓
Cloudinary response mapped to req.file
     ↓
Save to FileModel
*/
