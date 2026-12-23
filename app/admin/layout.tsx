import AdminShell from './components/AdminShell'
import { ToastProvider } from './components/ToastProvider'

// Auth protection is handled entirely by middleware.ts
// AdminShell conditionally renders sidebar — login page gets no sidebar
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <AdminShell>{children}</AdminShell>
    </ToastProvider>
  )
}
