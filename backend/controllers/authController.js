import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { Op } from 'sequelize';
import crypto from 'crypto';
import nodemailer from 'nodemailer';
import User from '../models/User.js';

// Generate JWT
const generateToken = (id) => {
    return jwt.sign({ id }, process.env.JWT_SECRET || 'secret', {
        expiresIn: '30d'
    });
};

// @desc    Register new user
// @route   POST /api/auth/register
// @access  Public
const registerUser = async (req, res) => {
    try {
        const { username, email, password, phoneNumber } = req.body;

        if (!username || !email || !password) {
            return res.status(400).json({ message: 'Please add all fields' });
        }

        // Check if user exists
        const userExists = await User.findOne({
            where: {
                [Op.or]: [{ email }, { username }]
            }
        });

        if (userExists) {
            return res.status(400).json({ message: 'User with this email or username already exists' });
        }

        // Hash password
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        // Create user
        const user = await User.create({
            username,
            email,
            password: hashedPassword,
            phoneNumber
        });

        if (user) {
            res.status(201).json({
                _id: user.id,
                username: user.username,
                email: user.email,
                phoneNumber: user.phoneNumber,
                webhookToken: user.webhookToken,
                token: generateToken(user.id)
            });
        } else {
            res.status(400).json({ message: 'Invalid user data' });
        }
    } catch (error) {
        console.error("Register API Error:", error);
        res.status(500).json({ message: error.message || 'Server Error' });
    }
};

// @desc    Authenticate a user
// @route   POST /api/auth/login
// @access  Public
const loginUser = async (req, res) => {
    try {
        const { email, username, password } = req.body;
        const identifier = email || username;

        if (!identifier || !password) {
            return res.status(400).json({ message: 'Please provide email or username, and password' });
        }

        // Check for user by email or username
        const user = await User.findOne({ 
            where: { 
                [Op.or]: [{ email: identifier }, { username: identifier }] 
            } 
        });

        if (user && (await bcrypt.compare(password, user.password))) {
            res.json({
                _id: user.id,
                username: user.username,
                email: user.email,
                phoneNumber: user.phoneNumber,
                webhookToken: user.webhookToken,
                token: generateToken(user.id)
            });
        } else {
            res.status(400).json({ message: 'Invalid credentials' });
        }
    } catch (error) {
        console.error("Login API Error:", error);
        res.status(500).json({ message: error.message || 'Server Error' });
    }
};

// @desc    Get user data
// @route   GET /api/auth/me
// @access  Private
const getMe = async (req, res) => {
    try {
        const user = await User.findByPk(req.user.id);
        res.status(200).json({
            id: user.id,
            username: user.username,
            email: user.email,
            phoneNumber: user.phoneNumber,
            webhookToken: user.webhookToken
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server Error' });
    }
};

// @desc    Forgot password
// @route   POST /api/auth/forgot-password
// @access  Public
const forgotPassword = async (req, res) => {
    try {
        const email = req.body?.email;
        if (typeof email !== 'string' || !email.trim()) {
            return res.status(400).json({ message: 'Please enter your email address.' });
        }
        const { SMTP_HOST, SMTP_USER, SMTP_PASS, SMTP_FROM, SMTP_PORT } = process.env;
        const { BREVO_API_KEY, BREVO_SENDER_EMAIL } = process.env;
        const useBrevo = Boolean(BREVO_API_KEY && BREVO_SENDER_EMAIL);
        if (!useBrevo && (!SMTP_HOST || !SMTP_USER || !SMTP_PASS || !SMTP_FROM)) {
            return res.status(503).json({ message: 'Password reset email is currently unavailable. Please contact support.' });
        }
        const message = 'If an account exists for this email address, a password reset link will be sent.';
        const user = await User.findOne({ where: { email: email.trim() } });
        if (!user) return res.status(200).json({ message });

        const resetToken = crypto.randomBytes(32).toString('hex');
        const hashedToken = crypto.createHash('sha256').update(resetToken).digest('hex');
        user.resetPasswordToken = hashedToken;
        user.resetPasswordExpires = new Date(Date.now() + 3600000);
        await user.save();

        const frontendUrl = process.env.FRONTEND_URL || (process.env.NODE_ENV === 'production'
            ? 'https://expense-trackr-psi.vercel.app' : 'http://localhost:3000');
        const resetUrl = new URL('/reset-password/' + resetToken, frontendUrl).toString();
        const subject = 'Reset your ExpenseTrackr password';
        const textContent = 'Open this link within one hour to reset your password: ' + resetUrl + '\n\nIf you did not request a reset, you can ignore this email.';
        try {
            if (useBrevo) {
                const response = await fetch('https://api.brevo.com/v3/smtp/email', {
                    method: 'POST',
                    headers: { 'api-key': BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
                    body: JSON.stringify({
                        sender: { name: 'ExpenseTrackr', email: BREVO_SENDER_EMAIL },
                        to: [{ email: user.email }],
                        subject,
                        textContent,
                    }),
                    signal: AbortSignal.timeout(15000),
                });
                if (!response.ok) {
                    const error = new Error('Brevo email delivery failed');
                    error.code = 'BREVO_HTTP_' + response.status;
                    throw error;
                }
            } else {
                const port = Number(SMTP_PORT || 587);
                const transporter = nodemailer.createTransport({
                    host: SMTP_HOST,
                    port,
                    secure: port === 465,
                    auth: { user: SMTP_USER, pass: SMTP_PASS },
                    connectionTimeout: 10000,
                    greetingTimeout: 10000,
                    socketTimeout: 15000,
                });
                await transporter.sendMail({ from: SMTP_FROM, to: user.email, subject, text: textContent });
            }
        } catch (mailError) {
            await User.update({ resetPasswordToken: null, resetPasswordExpires: null }, {
                where: { id: user.id, resetPasswordToken: hashedToken }
            });
            console.error('Password reset delivery failed:', mailError.code || mailError.name || 'Email provider error');
            return res.status(503).json({ message: 'Password reset email is currently unavailable. Please try again later.' });
        }
        return res.status(200).json({ message });
    } catch (error) {
        console.error('Password reset request failed:', error.name);
        return res.status(500).json({ message: 'Server Error' });
    }
};

// @desc    Reset password
// @route   PUT /api/auth/reset-password/:token
// @access  Public
const resetPassword = async (req, res) => {
    try {
        if (typeof req.body?.password !== 'string' || req.body.password.length < 6) {
            return res.status(400).json({ message: 'Password must contain at least 6 characters.' });
        }

        // Hash token from params (since we store it hashed)
        const resetPasswordToken = crypto
            .createHash('sha256')
            .update(req.params.token)
            .digest('hex');

        const user = await User.findOne({
            where: {
                resetPasswordToken,
                resetPasswordExpires: { [Op.gt]: Date.now() }
            }
        });

        if (!user) {
            return res.status(400).json({ message: 'Invalid or expired token' });
        }

        // Hash new password
        const salt = await bcrypt.genSalt(10);
        const password = await bcrypt.hash(req.body.password, salt);
        const [updated] = await User.update({
            password,
            resetPasswordToken: null,
            resetPasswordExpires: null,
        }, {
            where: { id: user.id, resetPasswordToken, resetPasswordExpires: { [Op.gt]: new Date() } }
        });
        if (!updated) return res.status(400).json({ message: 'Invalid or expired token' });

        res.status(200).json({ message: 'Password reset successful. You can now log in.' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server Error' });
    }
};

export {
    registerUser,
    loginUser,
    getMe,
    forgotPassword,
    resetPassword
};
