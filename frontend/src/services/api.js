import axios from 'axios'

// Dynamically determine API URL based on where the frontend is loaded from
// If localhost, use localhost:5000
// If 192.168.x.x, use 192.168.x.x:5000 (LAN)
const getApiUrl = () => {
  if (import.meta.env.VITE_API_URL) return import.meta.env.VITE_API_URL
  const hostname = window.location.hostname
  return `http://${hostname}:5000/api`
}

export const API_BASE_URL = getApiUrl()

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 90000,
  headers: {
    'Content-Type': 'application/json'
  }
})

// Start waking the backend while the user is reading or filling the sign-in form.
let warmup;
export const warmBackend = () => {
  if (!warmup) {
    warmup = api.get('/health', { skipAuth: true }).catch(() => {}).finally(() => { warmup = null })
  }
  return warmup
}

// Request interceptor
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('authToken')
    config._authToken = config.skipAuth ? null : token
    if (token && !config.skipAuth) {
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  },
  (error) => Promise.reject(error)
)

// Response interceptor
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error.config
    const sameSession = config?.skipAuth || config?._authToken === localStorage.getItem('authToken')
    const transient = !error.response || [502, 503, 504].includes(error.response.status)
    // Only retry reads, never writes that may already have succeeded.
    if (config?.method === 'get' && sameSession && transient && !config._retried && !config.signal?.aborted) {
      config._retried = true
      config.timeout = 30000
      await new Promise(resolve => setTimeout(resolve, 1200))
      if (config.skipAuth || config._authToken === localStorage.getItem('authToken')) return api(config)
    }
    if (error.response?.status === 401 && sameSession && !config?.skipAuth) {
      localStorage.removeItem('authToken')
      window.location.href = '/login'
    }
    return Promise.reject(error)
  }
)

export const expenseAPI = {
  getDashboard: () => api.get('/dashboard'),
  // Expenses
  getAllExpenses: () => api.get('/expenses'),
  getExpenseById: (id) => api.get(`/expenses/${id}`),
  createExpense: (data) => api.post('/expenses', data),
  updateExpense: (id, data) => api.put(`/expenses/${id}`, data),
  deleteExpense: (id) => api.delete(`/expenses/${id}`),
  getExpenseStats: () => api.get('/expenses/stats'),
  getExpenseTrend: () => api.get('/expenses/trend'),

  // Categories
  getCategories: () => api.get('/categories'),
  createCategory: (name) => api.post('/categories', { name }),
  deleteCategory: (name) => api.delete(`/categories/${name}`),

  // Budget
  getBudget: () => api.get('/budget'),
  updateBudget: (data) => api.put('/budget', data),

  // Reports
  getMonthlyReport: (month, year) => api.get(`/reports/monthly?month=${month}&year=${year}`),
  getCategoryReport: () => api.get('/reports/category')
}

export const authAPI = {
  login: (credentials) => api.post('/auth/login', credentials),
  register: (userData) => api.post('/auth/register', userData),
  getMe: () => api.get('/auth/me'),
  forgotPassword: (email) => api.post('/auth/forgot-password', { email }),
  resetPassword: (token, password) => api.put(`/auth/reset-password/${token}`, { password })
}

export const aiAPI = {
  predict: () => api.get('/ai/predict')
}

export const smsAPI = {
  generateToken: () => api.post('/sms/token')
}

export default api;
