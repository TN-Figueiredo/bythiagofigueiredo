-- =============================================================================
-- MIGRATION: home do canal por idioma, T16. RLS de leitura pública só vê vídeo
-- público (privacy_status = 'public') e comentário de vídeo público.
-- A policy staff_read_all (can_edit_site) não muda: o editor continua vendo tudo.
-- Idempotente.
-- =============================================================================

drop policy if exists "youtube_videos_public_read" on public.youtube_videos;
create policy "youtube_videos_public_read" on public.youtube_videos
  for select
  using (
    public.site_visible(site_id)
    and is_hidden = false
    and privacy_status = 'public'
  );

drop policy if exists "youtube_curated_comments_public_read" on public.youtube_curated_comments;
create policy "youtube_curated_comments_public_read" on public.youtube_curated_comments
  for select
  using (
    public.site_visible(site_id)
    and exists (
      select 1 from public.youtube_videos v
      where v.id = video_id
        and v.site_id = youtube_curated_comments.site_id
        and v.privacy_status = 'public'
        and not v.is_hidden
    )
  );
