import React from 'react'
import {
  DashboardIcon,
  LibraryIcon,
  ChatIcon,
  GearIcon,
  PlusIcon,
  SunIcon,
  MoonIcon,
  LogoutIcon,
  SparklesIcon,
} from './Icons'

export default function Sidebar({
  activeTab,
  onSelectTab,
  onNewLecture,
  user,
  onLogout,
  theme,
  onToggleTheme,
  lectureCount = 0,
}) {
  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: <DashboardIcon size={18} /> },
    {
      id: 'lectures',
      label: 'My Lectures',
      icon: <LibraryIcon size={18} />,
      badge: lectureCount > 0 ? lectureCount : null,
    },
    { id: 'chat', label: 'AI Chat', icon: <ChatIcon size={18} /> },
    { id: 'settings', label: 'Settings', icon: <GearIcon size={18} /> },
  ]

  return (
    <aside className="app-sidebar">
      <div className="sidebar-header">
        <div className="sidebar-brand" onClick={() => onSelectTab('dashboard')}>
          <div className="brand-logo-icon">
            <SparklesIcon size={20} />
          </div>
          <div className="brand-text">
            <span className="brand-title">LectureMind</span>
            <span className="brand-badge">AI</span>
          </div>
        </div>
      </div>

      <div className="sidebar-actions">
        <button
          className="btn-new-lecture"
          onClick={onNewLecture}
          title="Start a new lecture recording or upload"
        >
          <PlusIcon size={16} />
          <span>New Lecture</span>
        </button>
      </div>

      <nav className="sidebar-nav">
        {navItems.map((item) => {
          const isActive = activeTab === item.id
          return (
            <button
              key={item.id}
              className={`sidebar-nav-item ${isActive ? 'active' : ''}`}
              onClick={() => onSelectTab(item.id)}
            >
              <span className="nav-icon">{item.icon}</span>
              <span className="nav-label">{item.label}</span>
              {item.badge !== null && item.badge !== undefined && (
                <span className="nav-badge">{item.badge}</span>
              )}
            </button>
          )
        })}
      </nav>

      <div className="sidebar-footer">
        <div className="theme-toggle-row">
          <span className="theme-label">Theme</span>
          <button
            className="btn-theme-toggle"
            onClick={onToggleTheme}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          >
            {theme === 'dark' ? <SunIcon size={16} /> : <MoonIcon size={16} />}
            <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
          </button>
        </div>

        <div className="user-profile-card">
          <div className="user-avatar">
            {user?.username ? user.username.charAt(0).toUpperCase() : 'U'}
          </div>
          <div className="user-info">
            <span className="user-name">{user?.username || 'User'}</span>
            <span className="user-role">{user?.is_admin ? 'Administrator' : 'Student'}</span>
          </div>
          <button
            className="btn-logout"
            onClick={onLogout}
            title="Sign out of LectureMind AI"
          >
            <LogoutIcon size={16} />
          </button>
        </div>
      </div>
    </aside>
  )
}
