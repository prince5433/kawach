export const QR_LIFETIME_MS = 20_000;

export async function activateQRCode(QRModel, fileId, now = new Date()) {
    // Atomic initialization prevents simultaneous requests from resetting the timer.
    const activated = await QRModel.findOneAndUpdate(
        { fileId, expiresAt: { $exists: false } },
        { $set: { expiresAt: new Date(now.getTime() + QR_LIFETIME_MS) } },
        { new: true }
    );
    return activated || QRModel.findOne({ fileId });
}
