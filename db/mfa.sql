-- Additive MFA migration only. Does not alter users or client data.
CREATE TABLE IF NOT EXISTS user_mfa (
  user_id CHAR(36) NOT NULL PRIMARY KEY,
  secret_encrypted TEXT NULL,
  pending_secret_encrypted TEXT NULL,
  pending_expires_at DATETIME(3) NULL,
  enabled_at DATETIME(3) NULL,
  recovery_codes LONGTEXT NULL,
  session_version INT UNSIGNED NOT NULL DEFAULT 0,
  last_counter BIGINT NOT NULL DEFAULT -1,
  failed_attempts INT UNSIGNED NOT NULL DEFAULT 0,
  locked_until DATETIME(3) NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT user_mfa_user_fk FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS auth_mfa_challenges (
  token_hash CHAR(64) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  session_version INT UNSIGNED NOT NULL,
  primary_verified_at DATETIME(3) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT auth_mfa_challenges_user_fk FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  KEY auth_mfa_challenges_user_idx (user_id),
  KEY auth_mfa_challenges_expiry_idx (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
