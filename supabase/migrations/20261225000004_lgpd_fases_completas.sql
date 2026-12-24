-- =============================================================================
-- MIGRATION: LGPD — completa as fases 1 e 3 da exclusão de conta
-- =============================================================================
-- lgpd_phase1_cleanup: cópia de 20260703000002 mais: §7b (audit_log), §12
--   (consents), §13 (campaign_submissions, convites recebidos, tokens por
--   e-mail); §1 passa a alcançar também inscrição já cancelada; §2, §3, §4 e
--   §11 comparam o e-mail sem diferenciar maiúsculas; §4 redige por linha.
-- lgpd_phase3_prenullify_fks: cópia de 20260524000003 mais as 5 colunas com FK
--   NO ACTION para auth.users.
-- Só troca corpo de função (mesma assinatura e mesmos grants): pode ir ao banco
-- antes do código, e pode rodar de novo.
-- =============================================================================

set local lock_timeout = '5s';

CREATE OR REPLACE FUNCTION "public"."lgpd_phase1_cleanup"("p_user_id" "uuid", "p_pre_capture" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_master_admin uuid;
  v_master_ring uuid;
  v_email text;
  v_email_hash text;
  v_redacted_email text;
  v_emails text[];
  v_email_hashes text[];
BEGIN
  IF auth.role() NOT IN ('service_role','supabase_admin')
     AND auth.uid() IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'forbidden: can only clean up own account'
      USING ERRCODE = 'P0001';
  END IF;

  PERFORM set_config('app.skip_cascade_audit', '1', true);

  -- Per-user unique redacted email to avoid UNIQUE constraint collisions.
  v_redacted_email := '[REDACTED]-' || encode(sha256(p_user_id::text::bytea), 'hex') || '@redacted.invalid';

  SELECT id INTO v_master_ring FROM organizations WHERE parent_org_id IS NULL LIMIT 1;
  IF v_master_ring IS NOT NULL THEN
    SELECT user_id INTO v_master_admin
    FROM organization_members
    WHERE org_id = v_master_ring AND role = 'org_admin' AND user_id <> p_user_id
    LIMIT 1;
  END IF;

  SELECT COALESCE(array_agg(lower(e)), '{}'),
         COALESCE(array_agg(encode(sha256(convert_to(e, 'UTF8')), 'hex'))
                  || array_agg(encode(sha256(convert_to(lower(e), 'UTF8')), 'hex')), '{}')
    INTO v_emails, v_email_hashes
    FROM jsonb_array_elements_text(COALESCE(p_pre_capture->'newsletter_emails', '[]'::jsonb)) AS t(e);

  -- 1. Newsletter subscriptions anonymize via pre-captured emails.
  IF p_pre_capture ? 'newsletter_emails' THEN
    FOR v_email IN SELECT jsonb_array_elements_text(p_pre_capture->'newsletter_emails')
    LOOP
      v_email_hash := encode(sha256(v_email::bytea), 'hex');
      UPDATE newsletter_subscriptions
      SET email = v_email_hash,
          ip = NULL,
          user_agent = NULL,
          status = 'unsubscribed',
          unsubscribed_at = COALESCE(unsubscribed_at, now())
      WHERE email = v_email;
    END LOOP;
  END IF;

  -- 2. Contact submissions anonymize.
  IF p_pre_capture ? 'newsletter_emails' THEN
    UPDATE contact_submissions
    SET name = '[REDACTED]',
        email = v_redacted_email,
        message = '[REDACTED]',
        ip = NULL,
        user_agent = NULL
    WHERE lower(email::text) = ANY (v_emails);
  END IF;

  -- 3. Newsletter sends anonymize (subscriber_email, open_ip, open_user_agent).
  --    Uses per-user unique email to avoid UNIQUE(edition_id, subscriber_email) collision.
  IF p_pre_capture ? 'newsletter_emails' THEN
    UPDATE newsletter_sends
    SET subscriber_email = v_redacted_email,
        open_ip = NULL,
        open_user_agent = NULL
    WHERE lower(subscriber_email::text) = ANY (v_emails);
  END IF;

  -- 4. Sent emails anonymize (to_email, subject, metadata).
  --    O e-mail redigido é único por LINHA: sent_emails_welcome_unique e
  --    sent_emails_contact_autoreply_daily recusariam um valor repetido numa
  --    segunda exclusão (pedido cancelado, novo envio, novo pedido).
  IF p_pre_capture ? 'newsletter_emails' THEN
    UPDATE sent_emails
    SET to_email = '[REDACTED]-' || id::text || '@redacted.invalid',
        subject = '[REDACTED]',
        metadata = NULL
    WHERE lower(to_email::text) = ANY (v_emails);
  END IF;

  -- 5 + 6. Reassign content ownership to master_admin.
  UPDATE blog_posts SET owner_user_id = v_master_admin
    WHERE owner_user_id = p_user_id;
  UPDATE campaigns SET owner_user_id = v_master_admin
    WHERE owner_user_id = p_user_id;

  -- 7. Nullify authors.user_id.
  UPDATE authors SET user_id = NULL WHERE user_id = p_user_id;

  -- 7b. audit_log: tira o dado de rede e o contato da pessoa. Fica quem fez o
  --     quê e quando. Roda antes de §9 (que apaga o elo por actor) e antes de
  --     §13 (que apaga/redige os convites usados para achar as linhas).
  --     (a) colunas ip/user_agent são de quem AGIU: linha em que a pessoa agiu,
  --         ou linha sobre ela sem ator (service role em nome dela).
  WITH sobre AS (
    SELECT a.id
      FROM audit_log a
     WHERE (a.resource_type = 'consents' AND (
              COALESCE(a.after_data->>'user_id', a.before_data->>'user_id') = p_user_id::text
              OR a.resource_id IN (SELECT c.id FROM consents c WHERE c.user_id = p_user_id)
              -- consentimento anônimo juntado no login: acha o anonymous_id e limpa todas as linhas anônimas dele
              OR (COALESCE(a.after_data->>'user_id', a.before_data->>'user_id') IS NULL
                  AND COALESCE(a.after_data->>'anonymous_id', a.before_data->>'anonymous_id') IN (
                    SELECT COALESCE(x.after_data->>'anonymous_id', x.before_data->>'anonymous_id')
                      FROM audit_log x
                      JOIN consents c ON c.user_id = p_user_id
                       AND c.category = COALESCE(x.after_data->>'category', x.before_data->>'category')
                       AND c.granted_at = (COALESCE(x.after_data->>'granted_at', x.before_data->>'granted_at'))::timestamptz
                     WHERE x.resource_type = 'consents'
                       AND COALESCE(x.after_data->>'user_id', x.before_data->>'user_id') IS NULL))
            ))
        OR (a.resource_type = 'invitations' AND (
              lower(COALESCE(a.after_data->>'email', a.before_data->>'email')) = ANY (v_emails)
              OR COALESCE(a.after_data->>'accepted_by_user_id', a.before_data->>'accepted_by_user_id') = p_user_id::text
              OR a.resource_id IN (SELECT i.id FROM invitations i
                                    WHERE i.accepted_by_user_id = p_user_id OR lower(i.email::text) = ANY (v_emails))
            ))
        OR (a.resource_type IN ('waitlist_signup', 'waitlist_signups')
            AND a.after_data->>'email_hash' = ANY (v_email_hashes))
  )
  UPDATE audit_log a
     SET before_data = CASE WHEN a.id IN (SELECT id FROM sobre)
                            THEN a.before_data - 'ip' - 'user_agent' - 'email' - 'token'
                            ELSE a.before_data END,
         after_data  = CASE WHEN a.id IN (SELECT id FROM sobre)
                            THEN a.after_data - 'ip' - 'user_agent' - 'email' - 'token'
                            ELSE a.after_data END,
         ip          = CASE WHEN a.actor_user_id IS NULL OR a.actor_user_id = p_user_id THEN NULL ELSE a.ip END,
         user_agent  = CASE WHEN a.actor_user_id IS NULL OR a.actor_user_id = p_user_id THEN NULL ELSE a.user_agent END
   WHERE a.actor_user_id = p_user_id
      OR a.id IN (SELECT id FROM sobre);

  -- 8. Delete pending invitations this user sent.
  DELETE FROM invitations
  WHERE invited_by = p_user_id
    AND accepted_at IS NULL
    AND revoked_at IS NULL;

  -- 9. Null actor_user_id in audit_log.
  UPDATE audit_log SET actor_user_id = NULL WHERE actor_user_id = p_user_id;

  -- 10. Waitlist signups: anonymize via pre-captured emails.
  --     Citext-native comparison: cast array elements to public.citext for
  --     case-insensitive matching (NOT column to text — must be citext on both
  --     sides to use citext equality operator).
  --     consent_grant_at and consent_text_version are deliberately retained:
  --     they serve as Art.15 proof-of-consent on the anonymized row.
  IF p_pre_capture ? 'waitlist_emails' THEN
    UPDATE public.waitlist_signups
       SET email = encode(sha256(email::text::bytea),'hex'),
           ip = NULL, user_agent = NULL, locale = NULL, anonymized_at = now()
     WHERE email operator(public.=) ANY (
             SELECT (jsonb_array_elements_text(p_pre_capture->'waitlist_emails'))::public.citext)
       AND anonymized_at IS NULL;
  END IF;

  -- 11. Password reset attempts: anonymize by email (keyed, no user_id column).
  --     email is text and ip is inet — hash the email (hex) and null the ip so
  --     the security-audit trail keeps a (non-reversible) marker without PII.
  --     Uses the SAME auth-derived `newsletter_emails` set as the other
  --     email-keyed branches (§1-4). BTF-032's 30-day retention purge deletes
  --     these rows eventually; this strips PII IMMEDIATELY at erasure time.
  IF p_pre_capture ? 'newsletter_emails' THEN
    UPDATE public.password_reset_attempts
    SET email = encode(sha256(email::bytea), 'hex'),
        ip = NULL
    WHERE lower(email) = ANY (v_emails);
  END IF;

  -- 12. Consents: a linha fica até a fase 3; o dado de rede sai agora. Dentro da
  --     função a auditoria em cascata está desligada, então o valor antigo não é
  --     copiado para o audit_log.
  UPDATE public.consents SET ip = NULL, user_agent = NULL
   WHERE user_id = p_user_id AND (ip IS NOT NULL OR user_agent IS NOT NULL);

  -- 13. Tabelas ligadas só pelo e-mail.
  IF p_pre_capture ? 'newsletter_emails' THEN
    UPDATE public.campaign_submissions
       SET name = '[REDACTED]', interest = NULL, ip = NULL, user_agent = NULL,
           anonymized_at = now(),
           email = encode(sha256(convert_to(email::text, 'UTF8')), 'hex')
     WHERE lower(email::text) = ANY (v_emails) AND anonymized_at IS NULL;

    -- Convite RECEBIDO: pendente é apagado; aceito ou revogado perde o e-mail.
    DELETE FROM public.invitations
     WHERE accepted_at IS NULL AND revoked_at IS NULL
       AND lower(email::text) = ANY (v_emails);
    UPDATE public.invitations SET email = v_redacted_email
     WHERE accepted_by_user_id = p_user_id OR lower(email::text) = ANY (v_emails);

    DELETE FROM public.unsubscribe_tokens WHERE lower(email::text) = ANY (v_emails);
    DELETE FROM public.waitlist_dsar_tokens WHERE lower(email::text) = ANY (v_emails);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION "public"."lgpd_phase3_prenullify_fks"("p_user_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  -- Sem isto o gatilho copia convite e filiação inteiros (e-mail e token do convidado) para o audit_log.
  PERFORM set_config('app.skip_cascade_audit', '1', true);

  UPDATE public.authors SET user_id = NULL WHERE user_id = p_user_id;
  UPDATE public.blog_posts SET owner_user_id = NULL WHERE owner_user_id = p_user_id;
  UPDATE public.campaigns SET owner_user_id = NULL WHERE owner_user_id = p_user_id;
  UPDATE public.audit_log SET actor_user_id = NULL WHERE actor_user_id = p_user_id;
  UPDATE public.invitations SET invited_by = NULL WHERE invited_by = p_user_id;
  UPDATE public.invitations SET accepted_by_user_id = NULL WHERE accepted_by_user_id = p_user_id;
  UPDATE public.social_posts SET created_by = NULL WHERE created_by = p_user_id;
  UPDATE public.page_content SET updated_by = NULL WHERE updated_by = p_user_id;
  -- FKs NO ACTION para auth.users: sem isto o deleteUser é recusado.
  UPDATE public.blog_posts SET created_by = NULL WHERE created_by = p_user_id;
  UPDATE public.blog_posts SET updated_by = NULL WHERE updated_by = p_user_id;
  UPDATE public.campaigns SET created_by = NULL WHERE created_by = p_user_id;
  UPDATE public.campaigns SET updated_by = NULL WHERE updated_by = p_user_id;
  UPDATE public.site_memberships SET created_by = NULL WHERE created_by = p_user_id;
END $$;

revoke all on function public.lgpd_phase1_cleanup(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.lgpd_phase1_cleanup(uuid, jsonb) to service_role;
revoke all on function public.lgpd_phase3_prenullify_fks(uuid) from public, anon, authenticated;
grant execute on function public.lgpd_phase3_prenullify_fks(uuid) to service_role;
