import express from 'express';
import Expense from '../models/Expense.js';
import { getUserCategories } from '../controllers/categoryController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.get('/', protect, async (req, res) => {
    try {
        const [expenses, categories] = await Promise.all([
            Expense.findAll({
                where: { userId: req.user.id },
                order: [['date', 'DESC'], ['createdAt', 'DESC']],
            }),
            getUserCategories(req.user.id),
        ]);
        res.set('Cache-Control', 'private, no-store');
        res.json({ expenses, categories, budget: req.user.budget || 0 });
    } catch (error) {
        console.error('Error loading dashboard:', error.name);
        res.status(500).json({ message: 'Failed to load dashboard' });
    }
});

export default router;
