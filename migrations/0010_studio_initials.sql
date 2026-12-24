-- Store MemberSpark initials and combo returned by the centre identity (Initials Standard).
ALTER TABLE studio_accounts ADD COLUMN initials TEXT NOT NULL DEFAULT '';
ALTER TABLE studio_accounts ADD COLUMN initials_combo TEXT NOT NULL DEFAULT 'Aurora';
