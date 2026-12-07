import express from 'express';
import {loginController, registerController, testController} from '../controllers/authController.js';
import {isAuthenticated } from '../middlewares/authMiddleware.js';
import userModel from '../models/userModel.js';

 //router object
const router = express.Router();

// Define the registration route
router.post("/register", registerController);

//login|| post
router.post('/login',loginController);

// Restore UI state after refresh/new tabs without issuing a new login token.
router.get('/me', isAuthenticated, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
        const user = await userModel.findById(req.user._id).select('_id name email phone');
        if (!user) return res.status(401).json({ success: false, message: 'Please log in again' });
        res.json({ success: true, user });
    } catch {
        res.status(500).json({ success: false, message: 'Unable to restore your session' });
    }
});

// test routes

router.get('/test',isAuthenticated,testController)

export default router;
