CREATE TABLE connect.member_oauth_credential (
 org_id text NOT NULL, member_id text NOT NULL, provider text NOT NULL,
 external_user_id text, external_username text, encrypted_payload jsonb, key_id text, iv text, auth_tag text,
 token_expires_at timestamptz, refresh_expires_at timestamptz, scopes jsonb NOT NULL DEFAULT '[]'::jsonb, revoked_at timestamptz,
 state_hash text, state_expires_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT pk_member_oauth_credential PRIMARY KEY(org_id, member_id, provider),
 CONSTRAINT ck_member_oauth_credential_org_id CHECK(org_id ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
 CONSTRAINT ck_member_oauth_credential_member_id CHECK(member_id ~ '^mem_[0-9A-HJKMNP-TV-Z]{26}$'),
 CONSTRAINT ck_member_oauth_credential_provider CHECK(provider='github'),
 CONSTRAINT ck_member_oauth_credential_user CHECK(external_user_id ~ '^[1-9][0-9]{0,19}$' AND char_length(external_username) BETWEEN 1 AND 100),
 CONSTRAINT ck_member_oauth_credential_scopes CHECK(jsonb_typeof(scopes)='array'),
 CONSTRAINT ck_member_oauth_credential_state CHECK((state_hash IS NULL)=(state_expires_at IS NULL) AND state_hash ~ '^[a-f0-9]{64}$'),
 CONSTRAINT ck_member_oauth_credential_envelope CHECK(
   (encrypted_payload IS NULL AND key_id IS NULL AND iv IS NULL AND auth_tag IS NULL) OR
   (revoked_at IS NULL AND external_user_id IS NOT NULL AND external_username IS NOT NULL AND key_id IS NOT NULL
    AND encrypted_payload IS NOT NULL AND jsonb_typeof(encrypted_payload)='object'
    AND encrypted_payload ?& ARRAY['encryptedDek','dekIv','dekAuthTag','ciphertext','keyFingerprint']
    AND encrypted_payload - ARRAY['encryptedDek','dekIv','dekAuthTag','ciphertext','keyFingerprint'] = '{}'::jsonb
    AND iv IS NOT NULL AND auth_tag IS NOT NULL AND char_length(iv)=16 AND char_length(auth_tag)=24))
);
--> statement-breakpoint
ALTER TABLE connect.member_oauth_credential ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE connect.member_oauth_credential FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY rls_member_oauth_credential_org_isolation ON connect.member_oauth_credential
 USING (org_id=current_setting('fasrun.org_id',true)) WITH CHECK (org_id=current_setting('fasrun.org_id',true));
--> statement-breakpoint
COMMENT ON TABLE connect.member_oauth_credential IS '成员的 GitHub App 个人审批授权信封与一次性授权请求';
--> statement-breakpoint
COMMENT ON COLUMN connect.member_oauth_credential.org_id IS '组织标识';
--> statement-breakpoint
COMMENT ON COLUMN connect.member_oauth_credential.member_id IS '授权成员标识';
--> statement-breakpoint
COMMENT ON COLUMN connect.member_oauth_credential.provider IS '外部提供方';
--> statement-breakpoint
COMMENT ON COLUMN connect.member_oauth_credential.external_user_id IS '已核验的 GitHub 数字账号';
--> statement-breakpoint
COMMENT ON COLUMN connect.member_oauth_credential.external_username IS '已核验的 GitHub 登录名';
--> statement-breakpoint
COMMENT ON COLUMN connect.member_oauth_credential.encrypted_payload IS '仅 Connect 可解密的令牌密文与已封装数据密钥';
--> statement-breakpoint
COMMENT ON COLUMN connect.member_oauth_credential.key_id IS '主密钥版本';
--> statement-breakpoint
COMMENT ON COLUMN connect.member_oauth_credential.iv IS 'AES-GCM 随机向量';
--> statement-breakpoint
COMMENT ON COLUMN connect.member_oauth_credential.auth_tag IS 'AES-GCM 认证标签';
--> statement-breakpoint
COMMENT ON COLUMN connect.member_oauth_credential.token_expires_at IS '访问令牌到期时间';
--> statement-breakpoint
COMMENT ON COLUMN connect.member_oauth_credential.refresh_expires_at IS '刷新令牌到期时间';
--> statement-breakpoint
COMMENT ON COLUMN connect.member_oauth_credential.scopes IS '授权范围';
--> statement-breakpoint
COMMENT ON COLUMN connect.member_oauth_credential.revoked_at IS '本地授权吊销时间';
--> statement-breakpoint
COMMENT ON COLUMN connect.member_oauth_credential.state_hash IS '一次性授权随机数的 SHA-256 摘要';
--> statement-breakpoint
COMMENT ON COLUMN connect.member_oauth_credential.state_expires_at IS '授权请求过期时间';
--> statement-breakpoint
COMMENT ON COLUMN connect.member_oauth_credential.updated_at IS '更新时间';
