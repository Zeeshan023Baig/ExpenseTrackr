import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom'
// Deployment Sync v15
import { Toaster } from 'react-hot-toast'
import { lazy, Suspense, useContext } from 'react'
import { AuthProvider, useAuth } from './context/AuthContext'
import { ExpenseContext, ExpenseProvider } from './context/ExpenseContext'
import { ThemeProvider } from './context/ThemeContext'
import { Header, LoadingSpinner, ChatBot } from './components'
import Dashboard from './pages/Dashboard'
import Login from './pages/Login'

const Analytics = lazy(() => import('./pages/Analytics'))
const Expenses = lazy(() => import('./pages/Expenses'))
const AddExpense = lazy(() => import('./pages/AddExpense'))
const EditExpense = lazy(() => import('./pages/EditExpense'))
const Reports = lazy(() => import('./pages/Reports'))
const Register = lazy(() => import('./pages/Register'))
const ResetPassword = lazy(() => import('./pages/ResetPassword'))

const PrivateRoute = ({ children }) => {
  const { isAuthenticated } = useAuth()
  const { ready, loading, error, refresh } = useContext(ExpenseContext)
  if (!isAuthenticated) return <Navigate to="/login" />
  if (!ready) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center text-center gap-4">
        {error && !loading ? <>
          <p role="alert">{error}</p>
          <button className="btn btn-primary" onClick={refresh}>Retry</button>
        </> : <>
          <LoadingSpinner />
          <p role="status">Loading your expenses. The free server may take a moment to wake up.</p>
        </>}
      </div>
    )
  }
  return children
}

const AppContent = () => {
  const location = useLocation()
  const { loading, ready, error, refresh } = useContext(ExpenseContext)
  const isAuthPage = ['/login', '/register'].includes(location.pathname) || location.pathname.startsWith('/reset-password/')




  return (
    <div className="min-h-screen bg-surface-50 transition-colors duration-300 font-sans text-surface-900">
      {!isAuthPage && <Header />}


      {!isAuthPage && ready && loading && <p role="status" className="text-center text-sm text-surface-500 pt-2">Refreshing your data...</p>}
      {!isAuthPage && ready && error && <div role="alert" className="text-center text-sm p-2">{error} <button onClick={refresh} className="underline">Retry</button></div>}
      <main
        className={!isAuthPage ? 'container mx-auto px-4 py-8 max-w-7xl' : ''}
        style={{ paddingBottom: 'calc(2rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <Suspense fallback={<LoadingSpinner />}>
        <Routes>
          {/* Public Routes */}
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/reset-password/:token" element={<ResetPassword />} />

          {/* Private Routes */}
          <Route path="/" element={<PrivateRoute><Dashboard /></PrivateRoute>} />
          <Route path="/analytics" element={<PrivateRoute><Analytics /></PrivateRoute>} />
          <Route path="/expenses" element={<PrivateRoute><Expenses /></PrivateRoute>} />
          <Route path="/add" element={<PrivateRoute><AddExpense /></PrivateRoute>} />
          <Route path="/edit/:id" element={<PrivateRoute><EditExpense /></PrivateRoute>} />
          <Route path="/reports" element={<PrivateRoute><Reports /></PrivateRoute>} />

          {/* Catch all */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </Suspense>
      </main>
      {!isAuthPage && <ChatBot />}
      <Toaster position="top-right" />
    </div>
  )
}

const ExpenseSession = () => {
  const { user } = useAuth()
  return (
    <ExpenseProvider key={user?.id ?? user?._id ?? 'guest'}>
      <AppContent />
    </ExpenseProvider>
  )
}

function App() {
  return (
    <Router>
      <AuthProvider>
        <ThemeProvider>
          <ExpenseSession />
        </ThemeProvider>
      </AuthProvider>
    </Router>
  )
}

export default App