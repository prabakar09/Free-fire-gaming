import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Flame, Menu, ShieldCheck, Trophy, UserPlus, X } from 'lucide-react';

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const isHome = location.pathname === '/';

  const closeMenu = () => setOpen(false);

  return (
    <header className={`navbar ${isHome ? 'navbar--overlay' : ''}`}>
      <div className="navbar-inner">
        <NavLink to="/" className="brand-link" onClick={closeMenu}>
          <div className="brand-emblem" aria-hidden="true">
            <Flame size={21} color="#ffffff" strokeWidth={2.3} />
          </div>
          <div className="brand-text-wrap">
            <span className="brand-name">PETAiKARAN GAMING</span>
            <span className="brand-tag">Free Fire Esports</span>
          </div>
        </NavLink>

        <button
          type="button"
          className="nav-toggle"
          aria-label="Toggle navigation menu"
          onClick={() => setOpen((prev) => !prev)}
        >
          {open ? <X size={20} /> : <Menu size={20} />}
        </button>

        <nav className={`nav-links ${open ? 'open' : ''}`} aria-label="Primary">
          <NavLink
            to="/"
            end
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            onClick={closeMenu}
          >
            Home
          </NavLink>
          <NavLink
            to="/register"
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            onClick={closeMenu}
          >
            <UserPlus size={15} />
            Join Tournament
          </NavLink>
          <NavLink
            to="/tournament"
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            onClick={closeMenu}
          >
            <Trophy size={15} />
            Tournament & Payment
          </NavLink>
          <NavLink
            to="/admin"
            className={({ isActive }) =>
              `nav-item nav-item--admin ${isActive ? 'active' : ''}`
            }
            onClick={closeMenu}
          >
            <ShieldCheck size={15} />
            Admin
          </NavLink>
        </nav>
      </div>
    </header>
  );
}
