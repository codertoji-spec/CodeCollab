import RoomInvitations from '../components/RoomInvitations'
import DesktopRooms from './DesktopRooms'
import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import axios from 'axios'
import { useAuth } from '../context/AuthContext'
import { FiEdit2 } from 'react-icons/fi'
import usePageMeta from '../hooks/usePageMeta'

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000/api'

const authHeader = () => ({
  headers: { Authorization: `Bearer ${localStorage.getItem('cc_token')}` }
})

export default function MyRooms() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [failed, setFailed] = useState(false)

  usePageMeta({
    title: 'My Workspaces',
    description: 'View and manage all your past and active collaborative coding workspaces.',
    path: '/my-rooms',
    noindex: true
  });
  const [rooms, setRooms] = useState([])
  const [loading, setLoading] = useState(true)
  const [shareModal, setShareModal] = useState(null)
  const [renameModal, setRenameModal] = useState(null) // room object
  const [renameName, setRenameName] = useState('')
  const [renameLoading, setRenameLoading] = useState(false)
  const [renameError, setRenameError] = useState('')

  useEffect(() => {
    fetchRooms()
  }, [])

  const fetchRooms = async () => {
    try {
      setLoading(true)
      setFailed(false)
      const res = await axios.get(`${API}/rooms/list`, authHeader())
      setRooms(res.data.rooms || [])
    } catch (err) {
      setFailed(true)
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const enterRoom = (room) => {
    navigate(`/room/${room.id}`)
  }

  const openRenameModal = (room) => {
    setRenameModal(room)
    setRenameName(room.name)
    setRenameError('')
  }

  const handleRenameSubmit = async (e) => {
    e.preventDefault()
    if (!renameName.trim()) {
      setRenameError('Room name is required')
      return
    }
    setRenameLoading(true)
    setRenameError('')
    try {
      const res = await axios.patch(`${API}/rooms/${renameModal.id}`, { name: renameName.trim() }, authHeader())
      const updatedRoom = res.data.room
      setRooms(rooms.map(r => r.id === renameModal.id ? { ...r, name: updatedRoom.name } : r))
      setRenameModal(null)
    } catch (err) {
      setRenameError(err.response?.data?.error || 'Failed to rename room')
    } finally {
      setRenameLoading(false)
    }
  }

  const handleDeleteRoom = async (room) => {
    if (!window.confirm(`Delete “${room.name}” and its saved code and snapshots? This cannot be undone.`)) return
    const roomId = room.id
    try {
      await axios.delete(`${API}/rooms/${roomId}`, authHeader())
      setRooms(rooms.filter(r => r.id !== roomId))
    } catch (err) {
      console.error('Delete room error:', err)
      alert('Failed to delete room.')
    }
  }

  return (
    <div>
      <DesktopRooms user={user} logout={logout} rooms={rooms} loading={loading}
        failed={failed} retry={fetchRooms} enter={enterRoom} rename={openRenameModal}
        invite={setShareModal} remove={handleDeleteRoom} />

      {shareModal && <RoomInvitations key={shareModal.id} room={shareModal}
        onClose={() => setShareModal(null)} onEnter={enterRoom}
        onReplace={updated => {
          setShareModal(current => current?.id === updated.id ? updated : current)
        }} />}

      {/* Glassmorphic Rename Modal */}
      {renameModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center pointer-events-auto">
          {/* Modal Backdrop */}
          <div 
            className="absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity" 
            onClick={() => !renameLoading && setRenameModal(null)}
          />
          
          {/* Modal Content */}
          <div className="relative max-h-[90dvh] overflow-y-auto w-full max-w-md bg-[#0f0f13]/95 backdrop-blur-2xl border border-white/10 rounded-3xl p-4 sm:p-8 shadow-[0_0_50px_-12px_rgba(139,92,246,0.3)] animate-in fade-in zoom-in-95 duration-200 mx-4">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-2xl font-bold text-white flex items-center gap-2">
                <FiEdit2 className="w-5 h-5 text-purple-400" />
                Rename Room
              </h3>
              <button 
                type="button"
                aria-label="Close rename dialog"
                disabled={renameLoading}
                onClick={() => setRenameModal(null)} 
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-300 transition-colors focus:outline-none focus:ring-2 focus:ring-purple-400 disabled:opacity-50"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleRenameSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
                  Room Name
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={renameName}
                  onChange={(e) => setRenameName(e.target.value)}
                  placeholder="Enter workspace name..."
                  autoFocus
                  disabled={renameLoading}
                  className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white placeholder-slate-500 focus:outline-none focus:border-purple-500/80 focus:ring-1 focus:ring-purple-500 transition-all text-base sm:text-sm"
                />
              </div>

              {renameError && (
                <p className="text-red-400 text-xs">{renameError}</p>
              )}

              <div className="flex items-center justify-end gap-3 pt-4">
                <button
                  type="button"
                  disabled={renameLoading}
                  onClick={() => setRenameModal(null)}
                  className="px-4 py-2.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/5 text-sm font-medium transition-colors disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={renameLoading || !renameName.trim()}
                  className="px-5 py-2.5 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-bold rounded-xl transition-all shadow-lg shadow-purple-600/30 active:scale-95 flex items-center gap-2"
                >
                  {renameLoading ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      Saving...
                    </>
                  ) : (
                    'Save'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
