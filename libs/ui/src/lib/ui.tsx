/**
 * @gcp-portal/ui
 *
 * Production-grade shared component library.
 * All components use vanilla CSS classes defined by the consuming app's design system.
 * Glassmorphism dark-mode design; Tailwind v4 compatible.
 */
import React, { useEffect, useRef } from 'react';
import type { PermissionMatrix } from '@gcp-portal/permissions';
import { getEffectiveAppRole } from '@gcp-portal/permissions';
import type { AppName } from '@gcp-portal/permissions';

// ─── Types ──────────────────────────────────────────────────────────────────

export interface UserInfo {
  email: string;
  permissions: PermissionMatrix;
}

// ─── RoleBadge ───────────────────────────────────────────────────────────────

const ROLE_STYLES: Record<string, string> = {
  admin:  'role-badge role-badge--admin',
  owner:  'role-badge role-badge--owner',
  editor: 'role-badge role-badge--editor',
  viewer: 'role-badge role-badge--viewer',
};

export interface RoleBadgeProps {
  role: string;
}

export function RoleBadge({ role }: RoleBadgeProps) {
  return (
    <span className={ROLE_STYLES[role] ?? 'role-badge role-badge--viewer'}>
      {role}
    </span>
  );
}

// ─── Navbar ───────────────────────────────────────────────────────────────────

export interface NavbarProps {
  title: string;
  user?: UserInfo | null;
  /** The app context, used to derive the user's effective role badge. */
  app?: AppName;
  onLogout?: () => void;
  /** Injected children (e.g. breadcrumbs, action buttons) */
  actions?: React.ReactNode;
}

export function Navbar({ title, user, app, onLogout, actions }: NavbarProps) {
  const effectiveRole = user && app ? getEffectiveAppRole(user.permissions, app) : null;
  const isAdmin = user?.permissions.isAdmin;

  return (
    <nav className="navbar">
      <div className="navbar__brand">{title}</div>

      <div className="navbar__actions">{actions}</div>

      {user && (
        <div className="navbar__user">
          <span className="navbar__email">{user.email}</span>
          {isAdmin ? (
            <RoleBadge role="admin" />
          ) : effectiveRole ? (
            <RoleBadge role={effectiveRole} />
          ) : null}
          {onLogout && (
            <button className="btn btn--sm btn--ghost" onClick={onLogout} type="button">
              Sign out
            </button>
          )}
        </div>
      )}
    </nav>
  );
}

// ─── TileCard ─────────────────────────────────────────────────────────────────

export interface TileCardProps {
  icon?: string;
  title?: string;
  /** Alias for title, for backwards compat */
  label?: string;
  description: string;
  badge?: string;
  disabled?: boolean;
  onClick: () => void;
}

export function TileCard({
  icon,
  title,
  label,
  description,
  badge,
  disabled = false,
  onClick,
}: TileCardProps) {
  const displayTitle = title ?? label ?? '';

  return (
    <button
      type="button"
      className={`tile-card${disabled ? ' tile-card--disabled' : ''}`}
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      aria-label={`Open ${displayTitle}`}
    >
      {icon && <span className="tile-card__icon" aria-hidden="true">{icon}</span>}
      <div className="tile-card__body">
        <h3 className="tile-card__title">{displayTitle}</h3>
        <p className="tile-card__description">{description}</p>
      </div>
      {badge && <span className="tile-card__badge">{badge}</span>}
      <span className="tile-card__arrow" aria-hidden="true">→</span>
    </button>
  );
}

// ─── TileGrid ─────────────────────────────────────────────────────────────────

export interface TileGridProps {
  children: React.ReactNode;
  columns?: 2 | 3;
}

export function TileGrid({ children, columns = 3 }: TileGridProps) {
  return (
    <div className={`tile-grid tile-grid--cols-${columns}`}>
      {children}
    </div>
  );
}

// ─── Modal ────────────────────────────────────────────────────────────────────

export interface ModalProps {
  isOpen?: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  /** Size variant */
  size?: 'sm' | 'md' | 'lg' | 'fullscreen';
}

export function Modal({
  isOpen = true,
  title,
  onClose,
  children,
  size = 'md',
}: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  // Sync open/close state with the <dialog> element
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  // Close on Escape key (already handled natively by <dialog>, but we sync state)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleCancel = (e: Event) => {
      e.preventDefault();
      onClose();
    };
    dialog.addEventListener('cancel', handleCancel);
    return () => dialog.removeEventListener('cancel', handleCancel);
  }, [onClose]);

  // Close on backdrop click
  const handleBackdropClick = (e: React.MouseEvent<HTMLDialogElement>) => {
    if (e.target === dialogRef.current) onClose();
  };

  if (!isOpen) return null;

  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={dialogRef}
      className={`modal modal--${size}`}
      onClick={handleBackdropClick}
      aria-labelledby="modal-title"
    >
      <div className="modal__content">
        <div className="modal__header">
          <h2 id="modal-title" className="modal__title">{title}</h2>
          <button
            type="button"
            className="modal__close"
            onClick={onClose}
            aria-label="Close dialog"
          >
            ✕
          </button>
        </div>
        <div className="modal__body">{children}</div>
      </div>
    </dialog>
  );
}

// ─── LoadingSpinner ───────────────────────────────────────────────────────────

export function LoadingSpinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="spinner-wrap" role="status" aria-label={label}>
      <span className="spinner" aria-hidden="true" />
      <span className="spinner-label">{label}</span>
    </div>
  );
}

// ─── Alert ────────────────────────────────────────────────────────────────────

export type AlertVariant = 'error' | 'warning' | 'success' | 'info';

export interface AlertProps {
  variant?: AlertVariant;
  message: string;
}

const ALERT_ICONS: Record<AlertVariant, string> = {
  error:   '✖',
  warning: '⚠',
  success: '✔',
  info:    'ℹ',
};

export function Alert({ variant = 'error', message }: AlertProps) {
  return (
    <div className={`alert alert--${variant}`} role="alert">
      <span className="alert__icon" aria-hidden="true">{ALERT_ICONS[variant]}</span>
      <span>{message}</span>
    </div>
  );
}

// ─── EmptyState ───────────────────────────────────────────────────────────────

export interface EmptyStateProps {
  icon?: string;
  title: string;
  description?: string;
  action?: React.ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="empty-state">
      {icon && <span className="empty-state__icon" aria-hidden="true">{icon}</span>}
      <h3 className="empty-state__title">{title}</h3>
      {description && <p className="empty-state__description">{description}</p>}
      {action && <div className="empty-state__action">{action}</div>}
    </div>
  );
}
