import QRCode from 'qrcode';
import QRModel from '../models/qrModel.js';

// Generate QR code from cloudinary URL
export const generateQRCode = async (fileId, fileUrl) => {  //fileId = file in database ka doc ka -id ha , fileUrl = cloudinary URL
    try {
        // A small data URL avoids a second Cloudinary upload and image fetch.
        const qrCode = await QRCode.toDataURL(fileUrl, {
            errorCorrectionLevel: 'H',
            type: 'png',
            quality: 0.92,
            margin: 1
        });
        
        // Save QR code to database
        const newQRCode = new QRModel({
            fileId,   // file in database ka doc ka -id ha
            qrCode,
            fileUrl    // isma original file ka cloudinary url hai
        });

        await newQRCode.save();
        return qrCode;
    } catch (error) {
        console.error('Error generating QR code:', error);
        throw error;
    }
};
