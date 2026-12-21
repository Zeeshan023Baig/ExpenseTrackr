import { createContext, useState, useEffect, useContext, useRef } from 'react'
import { authAPI, warmBackend } from '../services/api'
import LoadingSpinner from '../components/LoadingSpinner'
import toast from 'react-hot-toast'

export const AuthContext = createContext()

export const useAuth = () => useContext(AuthContext)

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null)
    const [loading, setLoading] = useState(true)

    const [startupError, setStartupError] = useState(false)
    const checking = useRef(false)

    const checkLoggedIn = async () => {
        if (checking.current) return
        checking.current = true
        setLoading(true)
        setStartupError(false)
        try {
            if (localStorage.getItem('authToken')) {
                const { data } = await authAPI.getMe()
                setUser(data)
            } else {
                warmBackend()
            }
        } catch (error) {
            if (error.response?.status === 401) {
                localStorage.removeItem('authToken')
                setUser(null)
            } else {
                setStartupError(true)
            }
        } finally {
            checking.current = false
            setLoading(false)
        }
    }

    useEffect(() => { checkLoggedIn() }, [])

    const login = async (credentials) => {
        try {
            const { data } = await authAPI.login(credentials)
            localStorage.setItem('authToken', data.token)
            setUser(data)
            toast.success('Login successful! Welcome back.')
            return data
        } catch (error) {
            toast.error(error.response?.data?.message || 'Login failed')
            throw error
        }
    }

    const register = async (userData) => {
        try {
            const { data } = await authAPI.register(userData)
            localStorage.setItem('authToken', data.token)
            setUser(data)
            toast.success('Registration successful! Welcome.')
            return data
        } catch (error) {
            toast.error(error.response?.data?.message || 'Registration failed')
            throw error
        }
    }

    const logout = () => {
        localStorage.removeItem('authToken')
        setUser(null)
        toast.success('Logged out successfully')
    }

    const refreshUser = async () => {
        try {
            const { data } = await authAPI.getMe()
            setUser(data)
        } catch (error) {
            console.error('Failed to refresh user', error)
        }
    }

    const value = {
        user,
        loading,
        login,
        register,
        logout,
        refreshUser,
        isAuthenticated: !!user
    }

    return (
        <AuthContext.Provider value={value}>
            {loading ? <div className="min-h-screen flex flex-col items-center justify-center gap-4 text-center p-4">
                <LoadingSpinner />
                <p role="status">Connecting to ExpenseTrackr. The free server may take a moment to wake up.</p>
            </div> : startupError ? <div className="min-h-screen flex flex-col items-center justify-center gap-4 text-center p-4">
                <p role="alert">Unable to connect. Your session is still saved.</p>
                <button className="btn btn-primary" onClick={checkLoggedIn}>Retry</button>
            </div> : children}
        </AuthContext.Provider>
    )
}
