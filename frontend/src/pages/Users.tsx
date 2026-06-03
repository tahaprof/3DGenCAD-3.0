import React, { useState, useEffect } from 'react';
import { useAuthStore, type Role } from '../store/authStore';
import { Shield, Trash2, Plus, Search, User as UserIcon, X, Pencil, Check } from 'lucide-react';
import { Navigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import apiClient from '../api/client';

interface UserData {
  id: number;
  employee_id: string;
  email: string;
  first_name: string;
  last_name: string;
  full_name: string;
  role: Role;
  is_active: boolean;
}

const roleBadge = (role: Role) => {
  const base = 'inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium border';
  if (role === 'Admin')      return `${base} bg-purple-50 dark:bg-purple-900/30 text-purple-700 border-purple-200`;
  if (role === 'Manager')    return `${base} bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-800`;
  if (role === 'Technician') return `${base} bg-green-50 dark:bg-green-900/30 text-green-700 dark:text-green-400 border-green-200 dark:border-green-800`;
  return `${base} bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700`;
};

export default function Users() {
  const { user, updateProfile } = useAuthStore();

  if (user?.role !== 'Admin') return <Navigate to="/" replace />;

  const [users, setUsers]                     = useState<UserData[]>([]);
  const [searchTerm, setSearchTerm]           = useState('');
  const [isAddModalOpen, setIsAddModalOpen]   = useState(false);
  const [viewUser, setViewUser]               = useState<UserData | null>(null);
  const [editMode, setEditMode]               = useState(false);
  const [confirmDeleteUser, setConfirmDeleteUser] = useState<UserData | null>(null);

  // Add-user form
  const [firstName, setFirstName]   = useState('');
  const [lastName, setLastName]     = useState('');
  const [email, setEmail]           = useState('');
  const [newUserRole, setNewUserRole] = useState<Role>('Technician');
  const [isLoading, setIsLoading]   = useState(false);
  const [error, setError]           = useState('');

  // Edit-user form (inside detail modal)
  const [editFirst, setEditFirst]   = useState('');
  const [editLast, setEditLast]     = useState('');
  const [editEmail, setEditEmail]   = useState('');
  const [editRole, setEditRole]     = useState<Role>('Technician');
  const [editError, setEditError]   = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [savedOk, setSavedOk]       = useState(false);

  useEffect(() => { fetchUsers(); }, []);

  const fetchUsers = async () => {
    try {
      const res = await apiClient.get('users/');
      setUsers(Array.isArray(res.data) ? res.data : res.data.results || []);
    } catch (err) { console.error('Failed to fetch users:', err); }
  };

  const filteredUsers = users.filter(u =>
    (u.full_name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    (u.employee_id || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  const openView = (u: UserData) => {
    setViewUser(u);
    setEditMode(false);
    setEditError('');
    setSavedOk(false);
    setEditFirst(u.first_name);
    setEditLast(u.last_name);
    setEditEmail(u.email);
    setEditRole(u.role);
  };

  const closeView = () => { setViewUser(null); setEditMode(false); };

  const handleSaveEdit = async () => {
    if (!viewUser) return;
    setEditSaving(true);
    setEditError('');
    try {
      const res = await apiClient.patch(`users/${viewUser.id}/`, {
        first_name: editFirst,
        last_name:  editLast,
        email:      editEmail,
        role:       editRole,
      });
      const updated = res.data as UserData;
      setUsers(users.map(u => u.id === updated.id ? updated : u));
      setViewUser(updated);
      setEditMode(false);
      setSavedOk(true);
      if (updated.employee_id === user?.id) {
        updateProfile(updated.full_name, updated.role);
      }
      setTimeout(() => setSavedOk(false), 3000);
    } catch (err: any) {
      setEditError(err.response?.data?.detail || 'Failed to save changes.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleDeleteUser = (u: UserData) => {
    setConfirmDeleteUser(u);
    setViewUser(null);
  };

  const confirmDelete = async () => {
    if (!confirmDeleteUser) return;
    try {
      await apiClient.delete(`users/${confirmDeleteUser.id}/`);
      setUsers(users.filter(u => u.id !== confirmDeleteUser.id));
    } catch (err) {
      console.error('Failed to delete user:', err);
    } finally {
      setConfirmDeleteUser(null);
    }
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    try {
      const res = await apiClient.post('users/', {
        first_name: firstName, last_name: lastName, email, role: newUserRole,
      });
      setUsers([...users, res.data]);
      setIsAddModalOpen(false);
      setFirstName(''); setLastName(''); setEmail(''); setNewUserRole('Technician');
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Failed to add user.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="h-full flex flex-col space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">User Management</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Manage employee access and roles.</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search users..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="pl-9 pr-4 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 w-full sm:w-64"
            />
          </div>
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="flex items-center bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white px-4 py-2 rounded-xl text-sm font-medium transition-colors"
          >
            <Plus className="w-4 h-4 mr-2" />
            Add User
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-sm overflow-hidden flex flex-col">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-700">
            <thead className="bg-slate-50 dark:bg-slate-800/50">
              <tr>
                <th className="px-6 py-4 text-left text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Employee</th>
                <th className="px-6 py-4 text-left text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">ID</th>
                <th className="px-6 py-4 text-left text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Role</th>
                <th className="px-6 py-4 text-right text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
              <AnimatePresence>
                {filteredUsers.map(u => (
                  <motion.tr
                    key={u.id}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0, x: -20 }}
                    onClick={() => openView(u)}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                  >
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center">
                        <div className="flex-shrink-0 h-10 w-10 bg-indigo-50 dark:bg-indigo-900/30 rounded-full flex items-center justify-center border border-indigo-100 dark:border-indigo-800">
                          <UserIcon className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
                        </div>
                        <div className="ml-4">
                          <div className="text-sm font-medium text-slate-900 dark:text-white">{u.full_name}</div>
                          <div className="text-xs text-slate-400 dark:text-slate-500">{u.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className="font-mono bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded text-xs text-slate-600 dark:text-slate-400">{u.employee_id}</span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className={roleBadge(u.role)}>
                        {u.role === 'Admin' && <Shield className="w-3 h-3 mr-1" />}
                        {u.role}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                      <button
                        onClick={e => { e.stopPropagation(); handleDeleteUser(u); }}
                        disabled={u.employee_id === user?.id}
                        className="text-red-500 hover:text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30 p-2 rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </motion.tr>
                ))}
              </AnimatePresence>
            </tbody>
          </table>
          {filteredUsers.length === 0 && (
            <div className="p-8 text-center text-slate-500 dark:text-slate-400 text-sm">
              No users found matching your search.
            </div>
          )}
        </div>
      </div>

      {/* ── User Detail / Edit Modal ── */}
      <AnimatePresence>
        {viewUser && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={closeView}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="relative bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-md border border-slate-100 dark:border-slate-800 overflow-hidden"
            >
              {/* Top bar */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {editMode ? 'Edit Employee' : 'Employee Details'}
                </h2>
                <button onClick={closeView} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 transition-colors">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 space-y-5">
                {/* Avatar + ID */}
                <div className="flex items-center gap-4">
                  <div className="w-14 h-14 rounded-full bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-100 dark:border-indigo-800 flex items-center justify-center shrink-0">
                    <UserIcon className="w-7 h-7 text-indigo-600 dark:text-indigo-400" />
                  </div>
                  <div>
                    <p className="text-base font-semibold text-slate-900 dark:text-white">{viewUser.full_name}</p>
                    <span className="font-mono bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded text-xs text-slate-500 dark:text-slate-400">{viewUser.employee_id}</span>
                  </div>
                </div>

                {editError && (
                  <div className="px-3 py-2 bg-red-50 dark:bg-red-900/30 text-red-600 text-sm rounded-lg">{editError}</div>
                )}

                <AnimatePresence>
                  {savedOk && (
                    <motion.div
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      className="flex items-center gap-2 px-3 py-2 bg-green-50 dark:bg-green-900/30 text-green-700 dark:text-green-400 text-sm rounded-lg"
                    >
                      <Check className="w-4 h-4 shrink-0" />
                      Changes saved successfully.
                    </motion.div>
                  )}
                </AnimatePresence>

                {editMode ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">First Name</label>
                        <input
                          value={editFirst}
                          onChange={e => setEditFirst(e.target.value)}
                          className="w-full border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Last Name</label>
                        <input
                          value={editLast}
                          onChange={e => setEditLast(e.target.value)}
                          className="w-full border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Email</label>
                      <input
                        type="email"
                        value={editEmail}
                        onChange={e => setEditEmail(e.target.value)}
                        className="w-full border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Role</label>
                      <select
                        value={editRole}
                        onChange={e => setEditRole(e.target.value as Role)}
                        className="w-full border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                      >
                        <option value="Admin">Admin</option>
                        <option value="Manager">Manager</option>
                        <option value="Technician">Technician</option>
                        <option value="Viewer">Viewer</option>
                      </select>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl px-4 py-3">
                        <p className="text-xs text-slate-400 dark:text-slate-500 mb-0.5">First Name</p>
                        <p className="text-sm font-medium text-slate-900 dark:text-white">{viewUser.first_name}</p>
                      </div>
                      <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl px-4 py-3">
                        <p className="text-xs text-slate-400 dark:text-slate-500 mb-0.5">Last Name</p>
                        <p className="text-sm font-medium text-slate-900 dark:text-white">{viewUser.last_name}</p>
                      </div>
                    </div>
                    <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl px-4 py-3">
                      <p className="text-xs text-slate-400 dark:text-slate-500 mb-0.5">Email</p>
                      <p className="text-sm font-medium text-slate-900 dark:text-white">{viewUser.email || '—'}</p>
                    </div>
                    <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl px-4 py-3">
                      <p className="text-xs text-slate-400 dark:text-slate-500 mb-1">Role</p>
                      <span className={roleBadge(viewUser.role)}>
                        {viewUser.role === 'Admin' && <Shield className="w-3 h-3 mr-1" />}
                        {viewUser.role}
                      </span>
                    </div>
                  </div>
                )}

                {/* Action buttons */}
                <div className="flex gap-3 pt-1">
                  {editMode ? (
                    <>
                      <button
                        onClick={() => { setEditMode(false); setEditError(''); }}
                        className="flex-1 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl font-medium text-sm transition-colors"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={handleSaveEdit}
                        disabled={editSaving}
                        className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-xl font-medium text-sm transition-colors"
                      >
                        <Check className="w-4 h-4" />
                        {editSaving ? 'Saving...' : 'Save Changes'}
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        onClick={() => handleDeleteUser(viewUser)}
                        disabled={viewUser.employee_id === user?.id}
                        className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-red-50 dark:bg-red-900/20 hover:bg-red-100 dark:hover:bg-red-900/40 text-red-600 dark:text-red-400 rounded-xl font-medium text-sm transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                      >
                        <Trash2 className="w-4 h-4" />
                        Delete Account
                      </button>
                      <button
                        onClick={() => setEditMode(true)}
                        className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white rounded-xl font-medium text-sm transition-colors"
                      >
                        <Pencil className="w-4 h-4" />
                        Edit Info
                      </button>
                    </>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ── Delete Confirmation Modal ── */}
      <AnimatePresence>
        {confirmDeleteUser && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => setConfirmDeleteUser(null)}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="relative bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-sm border border-slate-100 dark:border-slate-800"
            >
              <div className="p-6">
                <div className="flex items-center justify-center w-12 h-12 rounded-full bg-red-100 dark:bg-red-900/30 mx-auto mb-4">
                  <Trash2 className="w-5 h-5 text-red-600 dark:text-red-400" />
                </div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white text-center mb-1">Delete User Account</h2>
                <p className="text-sm text-slate-500 dark:text-slate-400 text-center mb-6">
                  Are you sure you want to delete <span className="font-semibold text-slate-700 dark:text-slate-300">{confirmDeleteUser.full_name}</span> ({confirmDeleteUser.employee_id})? This action cannot be undone.
                </p>
                <div className="flex gap-3">
                  <button
                    onClick={() => setConfirmDeleteUser(null)}
                    className="flex-1 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl font-medium transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={confirmDelete}
                    className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl font-medium transition-colors"
                  >
                    Yes, Delete
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ── Add User Modal ── */}
      <AnimatePresence>
        {isAddModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => setIsAddModalOpen(false)}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="relative bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-md border border-slate-100 dark:border-slate-800"
            >
              <div className="p-6">
                <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-4">Add New Employee</h2>
                <form onSubmit={handleAddUser} className="space-y-4">
                  {error && (
                    <div className="p-3 bg-red-50 dark:bg-red-900/30 text-red-600 text-sm rounded-lg text-center">{error}</div>
                  )}
                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">First Name</label>
                    <input type="text" required value={firstName} onChange={e => setFirstName(e.target.value)}
                      className="w-full border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                      placeholder="e.g. Jane" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Last Name</label>
                    <input type="text" required value={lastName} onChange={e => setLastName(e.target.value)}
                      className="w-full border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                      placeholder="e.g. Doe" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Personal Email</label>
                    <input type="email" required value={email} onChange={e => setEmail(e.target.value)}
                      className="w-full border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                      placeholder="e.g. jane.doe@example.com" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Role</label>
                    <select value={newUserRole} onChange={e => setNewUserRole(e.target.value as Role)}
                      className="w-full border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none bg-white dark:bg-slate-800 text-slate-900 dark:text-white">
                      <option value="Admin">Admin</option>
                      <option value="Manager">Manager</option>
                      <option value="Technician">Technician</option>
                      <option value="Viewer">Viewer</option>
                    </select>
                  </div>
                  <div className="pt-4 flex gap-3">
                    <button type="button" onClick={() => setIsAddModalOpen(false)}
                      className="flex-1 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl font-medium transition-colors">
                      Cancel
                    </button>
                    <button type="submit" disabled={isLoading}
                      className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-xl font-medium transition-colors shadow-sm shadow-blue-500/20">
                      {isLoading ? 'Adding...' : 'Add User'}
                    </button>
                  </div>
                </form>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
