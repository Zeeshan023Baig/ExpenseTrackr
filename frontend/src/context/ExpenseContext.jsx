// Forced redeploy for Vercel sync
import { createContext, useState, useCallback, useEffect, useRef } from 'react'
import { expenseAPI } from '../services/api'
import { useAuth } from './AuthContext'

export const ExpenseContext = createContext()

export const ExpenseProvider = ({ children }) => {
  const { isAuthenticated } = useAuth()
  const [expenses, setExpenses] = useState([])
  const [budget, setBudget] = useState(0)
  const [categories, setCategories] = useState([])
  const [loading, setLoading] = useState(isAuthenticated)
  const [ready, setReady] = useState(false)
  const lastFetched = useRef(0)
  const inFlight = useRef(null)
  const mutations = useRef(0)
  const pendingWrites = useRef(0)
  const [error, setError] = useState(null)

  // Keep financial data in memory for the current account. Refresh on return to the tab.
  const fetchData = useCallback(() => {
    if (!isAuthenticated || pendingWrites.current) return Promise.resolve()
    if (inFlight.current) return inFlight.current
    const version = mutations.current
    setLoading(true)
    setError(null)
    const request = expenseAPI.getDashboard().catch(async error => {
      // The frontend may deploy before the backend; retain compatibility during rollout.
      if (error.response?.status !== 404) throw error
      const [expenses, budget, categories] = await Promise.all([
        expenseAPI.getAllExpenses(), expenseAPI.getBudget(), expenseAPI.getCategories(),
      ])
      return { data: { expenses: expenses.data, budget: budget.data.budget, categories: categories.data } }
    }).then(({ data }) => {
      if (version !== mutations.current) return
      setExpenses(Array.isArray(data.expenses) ? data.expenses : [])
      setBudget(data.budget || 0)
      setCategories(Array.isArray(data.categories) ? data.categories : [])
      setReady(true)
      lastFetched.current = Date.now()
    }).catch(() => {
      if (version === mutations.current) setError('Could not load your expenses. Please retry.')
    }).finally(() => {
      inFlight.current = null
      setLoading(false)
    })
    inFlight.current = request
    return request
  }, [isAuthenticated])

  useEffect(() => {
    if (!isAuthenticated) return
    fetchData()
    const refresh = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastFetched.current > 60000) fetchData()
    }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [fetchData, isAuthenticated])

  // An older read must never overwrite a successful mutation.
  const beginWrite = () => { mutations.current++; pendingWrites.current++ }
  const endWrite = () => { mutations.current++; pendingWrites.current-- }

  const updateUserBudget = useCallback(async (amount) => {
    beginWrite()
    try {
      const response = await expenseAPI.updateBudget({ budget: amount })
      setBudget(response.data.budget)
      return response.data
    } catch (err) {
      console.error('Error updating budget:', err)
      throw err
    } finally {
      endWrite()
    }
  }, [])

  // Expenses actions
  const addExpense = useCallback(async (expenseData) => {
    beginWrite()
    try {
      const response = await expenseAPI.createExpense(expenseData)
      setExpenses(prev => {
        const newExpenses = [response.data, ...prev]
        return newExpenses
      })
      return response.data
    } catch (err) {
      console.error('Error adding expense:', err)
      console.error('Server response:', err.response?.data)
      setError(err.response?.data?.message || 'Failed to add expense')
      throw err
    } finally {
      endWrite()
    }
  }, [])

  const deleteExpense = useCallback(async (id) => {
    beginWrite()
    try {
      await expenseAPI.deleteExpense(id)
      setExpenses(prev => prev.filter(expense => String(expense.id) !== String(id)))
    } catch (err) {
      console.error('Error deleting expense:', err)
      setError('Failed to delete expense')
      throw err
    } finally {
      endWrite()
    }
  }, [])

  const updateExpense = useCallback(async (id, updates) => {
    beginWrite()
    try {
      const response = await expenseAPI.updateExpense(id, updates)
      setExpenses(prev =>
        prev.map(expense =>
          String(expense.id) === String(id) ? response.data : expense
        )
      )
    } catch (err) {
      console.error('Error updating expense:', err)
      setError('Failed to update expense')
      throw err
    } finally {
      endWrite()
    }
  }, [])

  const addCategory = useCallback(async (name) => {
    beginWrite()
    try {
      const response = await expenseAPI.createCategory(name)
      setCategories(prev => [...new Set([...prev, response.data.name])])
      return response.data
    } catch (err) {
      console.error('Error adding category:', err)
      throw err
    } finally {
      endWrite()
    }
  }, [])

  const removeCategory = useCallback(async (name) => {
    beginWrite()
    try {
      await expenseAPI.deleteCategory(name)
      setCategories(prev => prev.filter(c => c !== name))
    } catch (err) {
      console.error('Error removing category:', err)
      throw err
    } finally {
      endWrite()
    }
  }, [])

  const getExpensesByCategory = useCallback((category) => {
    if (!Array.isArray(expenses)) return []
    return expenses.filter(expense => expense.category === category)
  }, [expenses])

  const getTotalExpenses = useCallback(() => {
    if (!Array.isArray(expenses)) return 0
    return expenses.reduce((total, expense) => total + expense.amount, 0)
  }, [expenses])

  const getExpensesByDateRange = useCallback((startDate, endDate) => {
    if (!Array.isArray(expenses)) return []
    return expenses.filter(expense => {
      const expenseDate = new Date(expense.date || expense.createdAt)
      return expenseDate >= startDate && expenseDate <= endDate
    })
  }, [expenses])


  const value = {
    expenses,
    budget,
    categories,
    loading,
    ready,
    error,
    refresh: fetchData,
    addExpense,
    deleteExpense,
    updateExpense,
    updateUserBudget,
    addCategory,
    removeCategory,
    getExpensesByCategory,
    getTotalExpenses,
    getExpensesByDateRange
  }

  return (
    <ExpenseContext.Provider value={value}>
      {children}
    </ExpenseContext.Provider>
  )
}
