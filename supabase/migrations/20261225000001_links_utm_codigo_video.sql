-- =============================================================================
-- MIGRATION: utm_content preserva o código de vídeo do YouTube
--
-- normalize_utm_value (20260518000003) passava utm_content por lower, colapso de
-- "--" e apara de "-". Código de vídeo diferencia caixa e pode ter hífen nas
-- pontas ou duplo. Espelha normalizeUtmValue em
-- packages/links/src/core/utm-normalizer.ts: se o valor decodificado e aparado
-- tem 11 caracteres [A-Za-z0-9_-], sai assim; senão segue a regra de sempre.
-- Único acréscimo ao corpo de produção: o bloco "utm_content". CREATE OR REPLACE
-- mantém dono e grants. Nenhuma linha existente é alterada.
-- Acima de 1024 caracteres a regra do código não é tentada (mesmo limite no
-- TypeScript): o bloco gera uma linha por caractere e a função é executável por anon.
--
-- VOLTA ATRÁS (nova migration com a função anterior, a de 20260518000003). Atenção:
-- depois de voltar, editar um campo UTM de um link (ou salvar um preset) regrava o
-- código em minúsculas e sem hífen das pontas, sem aviso. Antes de voltar, guardar:
--   select id, utm_content from tracked_links where utm_content ~ '[A-Z]|--|^-|-$';
--   select id, utm_content from link_utm_presets where utm_content ~ '[A-Z]|--|^-|-$';
--
--   CREATE OR REPLACE FUNCTION public.normalize_utm_value(
--     field_name text, raw_value text
--   ) RETURNS text LANGUAGE plpgsql IMMUTABLE STRICT AS $$
--   DECLARE v text;
--   BEGIN
--     IF raw_value IS NULL THEN RETURN NULL; END IF;
--     v := raw_value;
--     IF field_name = 'utm_term' THEN
--       v := lower(trim(v));
--       RETURN NULLIF(v, '');
--     END IF;
--     v := normalize(v, NFKD);
--     v := regexp_replace(v, E'[\\u0300-\\u036F]', '', 'g');
--     v := lower(trim(v));
--     v := regexp_replace(v, '\s+', '-', 'g');
--     v := regexp_replace(v, '[^a-z0-9._\-]', '', 'g');
--     v := regexp_replace(v, '-{2,}', '-', 'g');
--     v := regexp_replace(v, '^-+|-+$', '', 'g');
--     RETURN NULLIF(v, '');
--   END; $$;
-- =============================================================================

CREATE OR REPLACE FUNCTION public.normalize_utm_value(
  field_name text, raw_value text
) RETURNS text LANGUAGE plpgsql IMMUTABLE STRICT AS $$
DECLARE v text;
BEGIN
  IF raw_value IS NULL THEN RETURN NULL; END IF;
  v := raw_value;
  IF field_name = 'utm_content' THEN
    IF length(v) <= 1024 THEN
      DECLARE d text;
      BEGIN
        -- decodifica %XX como o decodeURIComponent, só no que pode casar: ASCII e
        -- os espaços que o trim() do JavaScript apara. %00 e o resto ficam com "%"
        -- e não casam (chr(0) daria erro).
        SELECT string_agg(
                 CASE
                   WHEN t.m[1] ~ '^%[0-7]' THEN chr(('x' || right(t.m[1], 2))::bit(8)::int)
                   WHEN length(t.m[1]) > 1 THEN ' '
                   ELSE t.m[1]
                 END, '' ORDER BY t.n)
          INTO d
          FROM regexp_matches(v, '%0[1-9A-Fa-f]|%[1-7][0-9A-Fa-f]|%[Cc]2%[Aa]0|%[Ee]1%9[Aa]%80|%[Ee]2%80%(?:8[0-9Aa]|[Aa][89Ff])|%[Ee]2%81%9[Ff]|%[Ee]3%80%80|%[Ee][Ff]%[Bb][Bb]%[Bb][Ff]|.', 'g') WITH ORDINALITY AS t(m, n);
        d := regexp_replace(d, E'^[\\u0009-\\u000D\\u0020\\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF]+|[\\u0009-\\u000D\\u0020\\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF]+$', '', 'g');
        IF d ~ '^[A-Za-z0-9_-]{11}$' THEN RETURN d; END IF;
      END;
    END IF;
  END IF;
  IF field_name = 'utm_term' THEN
    v := lower(trim(v));
    RETURN NULLIF(v, '');
  END IF;
  v := normalize(v, NFKD);
  v := regexp_replace(v, E'[\\u0300-\\u036F]', '', 'g');
  v := lower(trim(v));
  v := regexp_replace(v, '\s+', '-', 'g');
  v := regexp_replace(v, '[^a-z0-9._\-]', '', 'g');
  v := regexp_replace(v, '-{2,}', '-', 'g');
  v := regexp_replace(v, '^-+|-+$', '', 'g');
  RETURN NULLIF(v, '');
END; $$;
