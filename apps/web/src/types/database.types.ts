export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      ab_guarda_liberacoes: {
        Row: {
          desfeito_em: string | null
          desfeito_por: string | null
          id: string
          liberado_em: string
          liberado_por: string | null
          motivo_na_hora: string
          site_id: string
          valido_ate: string
          video_id: string
        }
        Insert: {
          desfeito_em?: string | null
          desfeito_por?: string | null
          id?: string
          liberado_em?: string
          liberado_por?: string | null
          motivo_na_hora: string
          site_id: string
          valido_ate: string
          video_id: string
        }
        Update: {
          desfeito_em?: string | null
          desfeito_por?: string | null
          id?: string
          liberado_em?: string
          liberado_por?: string | null
          motivo_na_hora?: string
          site_id?: string
          valido_ate?: string
          video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ab_guarda_liberacoes_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ab_guarda_liberacoes_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "youtube_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      ab_native_avaliacoes: {
        Row: {
          ate_lida_em: string | null
          avaliada_em: string
          aviso: string | null
          contagem: Json | null
          erro: string | null
          escritas: number | null
          estado_14: string
          estado_48: string | null
          estado_pos_liberacao: string | null
          id: number
          min_desde_escrita: number[] | null
          mistas_48: number | null
          mistas_48_fora_quarentena: number | null
          motivo_14: string | null
          registro_id: string | null
          retroativa: boolean
          site_id: string
          versao_regra: number
          video_id: string
        }
        Insert: {
          ate_lida_em?: string | null
          avaliada_em: string
          aviso?: string | null
          contagem?: Json | null
          erro?: string | null
          escritas?: number | null
          estado_14: string
          estado_48?: string | null
          estado_pos_liberacao?: string | null
          id?: never
          min_desde_escrita?: number[] | null
          mistas_48?: number | null
          mistas_48_fora_quarentena?: number | null
          motivo_14?: string | null
          registro_id?: string | null
          retroativa?: boolean
          site_id: string
          versao_regra: number
          video_id: string
        }
        Update: {
          ate_lida_em?: string | null
          avaliada_em?: string
          aviso?: string | null
          contagem?: Json | null
          erro?: string | null
          escritas?: number | null
          estado_14?: string
          estado_48?: string | null
          estado_pos_liberacao?: string | null
          id?: never
          min_desde_escrita?: number[] | null
          mistas_48?: number | null
          mistas_48_fora_quarentena?: number | null
          motivo_14?: string | null
          registro_id?: string | null
          retroativa?: boolean
          site_id?: string
          versao_regra?: number
          video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ab_native_avaliacoes_registro_id_fkey"
            columns: ["registro_id"]
            isOneToOne: false
            referencedRelation: "ab_native_tests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ab_native_avaliacoes_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ab_native_avaliacoes_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "youtube_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      ab_native_fichas: {
        Row: {
          atualizada_em: string
          campos: string[]
          criada_em: string
          criada_por: string | null
          descartada_em: string | null
          id: string
          lembrar_em: string | null
          registro_id: string | null
          site_id: string
          studio_aberto_em: string | null
          variantes: Json
          video_id: string
        }
        Insert: {
          atualizada_em?: string
          campos?: string[]
          criada_em?: string
          criada_por?: string | null
          descartada_em?: string | null
          id?: string
          lembrar_em?: string | null
          registro_id?: string | null
          site_id: string
          studio_aberto_em?: string | null
          variantes?: Json
          video_id: string
        }
        Update: {
          atualizada_em?: string
          campos?: string[]
          criada_em?: string
          criada_por?: string | null
          descartada_em?: string | null
          id?: string
          lembrar_em?: string | null
          registro_id?: string | null
          site_id?: string
          studio_aberto_em?: string | null
          variantes?: Json
          video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ab_native_fichas_registro_id_fkey"
            columns: ["registro_id"]
            isOneToOne: true
            referencedRelation: "ab_native_tests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ab_native_fichas_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ab_native_fichas_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "youtube_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      ab_native_obs_cursor: {
        Row: {
          avaliado_ate_rodada: number
          avaliado_em: string
          avaliado_motivo: string
          site_id: string
          validas_miniatura: number
          validas_titulo: number
          youtube_video_id: string
        }
        Insert: {
          avaliado_ate_rodada: number
          avaliado_em: string
          avaliado_motivo: string
          site_id: string
          validas_miniatura?: number
          validas_titulo?: number
          youtube_video_id: string
        }
        Update: {
          avaliado_ate_rodada?: number
          avaliado_em?: string
          avaliado_motivo?: string
          site_id?: string
          validas_miniatura?: number
          validas_titulo?: number
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ab_native_obs_cursor_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      ab_native_observados: {
        Row: {
          campo: string
          ficou: Json | null
          ficou_estado: string
          id: number
          motivo: string | null
          n_versoes: number
          primeira_troca_em: string
          site_id: string
          tipo_troca: string
          trocas: Json
          ultima_atualizacao_em: string
          veredito: string
          versao_regra: number
          youtube_video_id: string
        }
        Insert: {
          campo: string
          ficou?: Json | null
          ficou_estado: string
          id?: never
          motivo?: string | null
          n_versoes: number
          primeira_troca_em: string
          site_id: string
          tipo_troca: string
          trocas: Json
          ultima_atualizacao_em?: string
          veredito: string
          versao_regra: number
          youtube_video_id: string
        }
        Update: {
          campo?: string
          ficou?: Json | null
          ficou_estado?: string
          id?: never
          motivo?: string | null
          n_versoes?: number
          primeira_troca_em?: string
          site_id?: string
          tipo_troca?: string
          trocas?: Json
          ultima_atualizacao_em?: string
          veredito?: string
          versao_regra?: number
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ab_native_observados_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      ab_native_tests: {
        Row: {
          campos: string[]
          confirmado_em: string | null
          confirmado_por: string | null
          created_at: string
          descartado_em: string | null
          descartado_por: string | null
          desfecho_em: string | null
          desfecho_estado: string | null
          desfecho_motivo: string | null
          desfecho_versao_regra: number | null
          encerrado_em: string | null
          estado: string
          evidencia: Json
          evidencia_cortada: boolean
          id: string
          lembrete_notificado_em: string | null
          miniatura_a: Json | null
          notificacao_falhou_em: string | null
          notificacao_tentativas: number
          origem: string
          primeira_vista: string | null
          respondido_em: string | null
          resposta_dono: string | null
          resposta_mudada_em: string | null
          sinais_fracos: Json
          site_id: string
          titulo_oficial: string | null
          ultima_vista: string | null
          updated_at: string
          variante_vencedora: number | null
          variantes: Json | null
          variantes_titulo: Json | null
          vencedor_fonte: string | null
          vencedor_titulo: string | null
          vencedor_visto_em: string | null
          veredito: Json | null
          versao_regra: number | null
          video_id: string
          votos_titulo: Json | null
          youtube_video_id: string
        }
        Insert: {
          campos: string[]
          confirmado_em?: string | null
          confirmado_por?: string | null
          created_at?: string
          descartado_em?: string | null
          descartado_por?: string | null
          desfecho_em?: string | null
          desfecho_estado?: string | null
          desfecho_motivo?: string | null
          desfecho_versao_regra?: number | null
          encerrado_em?: string | null
          estado: string
          evidencia?: Json
          evidencia_cortada?: boolean
          id?: string
          lembrete_notificado_em?: string | null
          miniatura_a?: Json | null
          notificacao_falhou_em?: string | null
          notificacao_tentativas?: number
          origem: string
          primeira_vista?: string | null
          respondido_em?: string | null
          resposta_dono?: string | null
          resposta_mudada_em?: string | null
          sinais_fracos?: Json
          site_id: string
          titulo_oficial?: string | null
          ultima_vista?: string | null
          updated_at?: string
          variante_vencedora?: number | null
          variantes?: Json | null
          variantes_titulo?: Json | null
          vencedor_fonte?: string | null
          vencedor_titulo?: string | null
          vencedor_visto_em?: string | null
          veredito?: Json | null
          versao_regra?: number | null
          video_id: string
          votos_titulo?: Json | null
          youtube_video_id: string
        }
        Update: {
          campos?: string[]
          confirmado_em?: string | null
          confirmado_por?: string | null
          created_at?: string
          descartado_em?: string | null
          descartado_por?: string | null
          desfecho_em?: string | null
          desfecho_estado?: string | null
          desfecho_motivo?: string | null
          desfecho_versao_regra?: number | null
          encerrado_em?: string | null
          estado?: string
          evidencia?: Json
          evidencia_cortada?: boolean
          id?: string
          lembrete_notificado_em?: string | null
          miniatura_a?: Json | null
          notificacao_falhou_em?: string | null
          notificacao_tentativas?: number
          origem?: string
          primeira_vista?: string | null
          respondido_em?: string | null
          resposta_dono?: string | null
          resposta_mudada_em?: string | null
          sinais_fracos?: Json
          site_id?: string
          titulo_oficial?: string | null
          ultima_vista?: string | null
          updated_at?: string
          variante_vencedora?: number | null
          variantes?: Json | null
          variantes_titulo?: Json | null
          vencedor_fonte?: string | null
          vencedor_titulo?: string | null
          vencedor_visto_em?: string | null
          veredito?: Json | null
          versao_regra?: number | null
          video_id?: string
          votos_titulo?: Json | null
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ab_native_tests_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ab_native_tests_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "youtube_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      ab_test_cycles: {
        Row: {
          applied_metadata: Json | null
          avd_seconds: number | null
          backfill_attempts: number | null
          backfill_status: string | null
          clicks: number | null
          created_at: string
          ctr: number | null
          cycle_number: number
          end_reason: string | null
          ended_at: string | null
          estimated_clicks: number | null
          estimated_ctr: number | null
          estimated_impressions: number | null
          estimated_revenue: number | null
          id: string
          impressions: number | null
          likes: number | null
          started_at: string
          subscribers_gained: number | null
          test_id: string
          variant_id: string
          views: number | null
        }
        Insert: {
          applied_metadata?: Json | null
          avd_seconds?: number | null
          backfill_attempts?: number | null
          backfill_status?: string | null
          clicks?: number | null
          created_at?: string
          ctr?: number | null
          cycle_number: number
          end_reason?: string | null
          ended_at?: string | null
          estimated_clicks?: number | null
          estimated_ctr?: number | null
          estimated_impressions?: number | null
          estimated_revenue?: number | null
          id?: string
          impressions?: number | null
          likes?: number | null
          started_at?: string
          subscribers_gained?: number | null
          test_id: string
          variant_id: string
          views?: number | null
        }
        Update: {
          applied_metadata?: Json | null
          avd_seconds?: number | null
          backfill_attempts?: number | null
          backfill_status?: string | null
          clicks?: number | null
          created_at?: string
          ctr?: number | null
          cycle_number?: number
          end_reason?: string | null
          ended_at?: string | null
          estimated_clicks?: number | null
          estimated_ctr?: number | null
          estimated_impressions?: number | null
          estimated_revenue?: number | null
          id?: string
          impressions?: number | null
          likes?: number | null
          started_at?: string
          subscribers_gained?: number | null
          test_id?: string
          variant_id?: string
          views?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ab_test_cycles_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "ab_tests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ab_test_cycles_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "ab_test_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      ab_test_dias: {
        Row: {
          alcance_estado: string
          avg_view_percentage: number | null
          ciclos: Json
          ctr: number | null
          day_pt: string
          dia_de_troca: boolean | null
          engaged_views: number | null
          final: boolean
          impressoes: number | null
          metric_version: string | null
          motivo_nulo_meta: string | null
          motivo_sem_variante: string | null
          regra_duracao: string
          report_create_time: string | null
          retratado_em: string
          segundos_do_dia: number
          segundos_no_ar: number | null
          site_id: string
          source_report_id: string | null
          test_id: string
          troca_vista_em: string | null
          variant_id: string | null
          views: number | null
          views_estado: string
          views_fonte: string | null
          watch_time_minutes: number | null
          youtube_video_id: string
        }
        Insert: {
          alcance_estado: string
          avg_view_percentage?: number | null
          ciclos: Json
          ctr?: number | null
          day_pt: string
          dia_de_troca?: boolean | null
          engaged_views?: number | null
          final?: boolean
          impressoes?: number | null
          metric_version?: string | null
          motivo_nulo_meta?: string | null
          motivo_sem_variante?: string | null
          regra_duracao: string
          report_create_time?: string | null
          retratado_em: string
          segundos_do_dia: number
          segundos_no_ar?: number | null
          site_id: string
          source_report_id?: string | null
          test_id: string
          troca_vista_em?: string | null
          variant_id?: string | null
          views?: number | null
          views_estado: string
          views_fonte?: string | null
          watch_time_minutes?: number | null
          youtube_video_id: string
        }
        Update: {
          alcance_estado?: string
          avg_view_percentage?: number | null
          ciclos?: Json
          ctr?: number | null
          day_pt?: string
          dia_de_troca?: boolean | null
          engaged_views?: number | null
          final?: boolean
          impressoes?: number | null
          metric_version?: string | null
          motivo_nulo_meta?: string | null
          motivo_sem_variante?: string | null
          regra_duracao?: string
          report_create_time?: string | null
          retratado_em?: string
          segundos_do_dia?: number
          segundos_no_ar?: number | null
          site_id?: string
          source_report_id?: string | null
          test_id?: string
          troca_vista_em?: string | null
          variant_id?: string | null
          views?: number | null
          views_estado?: string
          views_fonte?: string | null
          watch_time_minutes?: number | null
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ab_test_dias_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      ab_test_polls: {
        Row: {
          id: string
          likes: number
          polled_at: string
          source: string
          test_id: string
          variant_id: string
          views: number
        }
        Insert: {
          id?: string
          likes?: number
          polled_at?: string
          source?: string
          test_id: string
          variant_id: string
          views?: number
        }
        Update: {
          id?: string
          likes?: number
          polled_at?: string
          source?: string
          test_id?: string
          variant_id?: string
          views?: number
        }
        Relationships: [
          {
            foreignKeyName: "ab_test_polls_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "ab_tests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ab_test_polls_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "ab_test_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      ab_test_restores: {
        Row: {
          attempts: number
          campo: string
          destino: string
          em: string
          erro: string | null
          escreveu: boolean | null
          estado: string
          forcado: boolean
          gravado_em: string
          id: number
          iniciativa: string | null
          motivo: string | null
          seq: number
          test_id: string
        }
        Insert: {
          attempts: number
          campo: string
          destino: string
          em: string
          erro?: string | null
          escreveu?: boolean | null
          estado: string
          forcado: boolean
          gravado_em?: string
          id?: never
          iniciativa?: string | null
          motivo?: string | null
          seq: number
          test_id: string
        }
        Update: {
          attempts?: number
          campo?: string
          destino?: string
          em?: string
          erro?: string | null
          escreveu?: boolean | null
          estado?: string
          forcado?: boolean
          gravado_em?: string
          id?: never
          iniciativa?: string | null
          motivo?: string | null
          seq?: number
          test_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ab_test_restores_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "ab_tests"
            referencedColumns: ["id"]
          },
        ]
      }
      ab_test_sondas: {
        Row: {
          dhash: string | null
          enviada_em: string | null
          erro: string | null
          etag: string | null
          hora: string
          http: number | null
          leitura_estado: string
          lida_em: string
          sha16: string | null
          site_id: string
          test_id: string
          variante_esperada: string | null
          variante_vista: string | null
          variantes_sem_referencia: number
          youtube_video_id: string
        }
        Insert: {
          dhash?: string | null
          enviada_em?: string | null
          erro?: string | null
          etag?: string | null
          hora: string
          http?: number | null
          leitura_estado: string
          lida_em: string
          sha16?: string | null
          site_id: string
          test_id: string
          variante_esperada?: string | null
          variante_vista?: string | null
          variantes_sem_referencia?: number
          youtube_video_id: string
        }
        Update: {
          dhash?: string | null
          enviada_em?: string | null
          erro?: string | null
          etag?: string | null
          hora?: string
          http?: number | null
          leitura_estado?: string
          lida_em?: string
          sha16?: string | null
          site_id?: string
          test_id?: string
          variante_esperada?: string | null
          variante_vista?: string | null
          variantes_sem_referencia?: number
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ab_test_sondas_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      ab_test_variants: {
        Row: {
          blob_key: string | null
          blob_url: string | null
          created_at: string
          dimensions: string | null
          file_size_bytes: number | null
          id: string
          is_original: boolean
          label: string
          metadata: Json | null
          sort_order: number
          source_variant_id: string | null
          test_id: string
          thumbnail_dhash: string | null
          title_text: string | null
        }
        Insert: {
          blob_key?: string | null
          blob_url?: string | null
          created_at?: string
          dimensions?: string | null
          file_size_bytes?: number | null
          id?: string
          is_original?: boolean
          label: string
          metadata?: Json | null
          sort_order?: number
          source_variant_id?: string | null
          test_id: string
          thumbnail_dhash?: string | null
          title_text?: string | null
        }
        Update: {
          blob_key?: string | null
          blob_url?: string | null
          created_at?: string
          dimensions?: string | null
          file_size_bytes?: number | null
          id?: string
          is_original?: boolean
          label?: string
          metadata?: Json | null
          sort_order?: number
          source_variant_id?: string | null
          test_id?: string
          thumbnail_dhash?: string | null
          title_text?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ab_test_variants_source_variant_id_fkey"
            columns: ["source_variant_id"]
            isOneToOne: false
            referencedRelation: "ab_test_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ab_test_variants_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "ab_tests"
            referencedColumns: ["id"]
          },
        ]
      }
      ab_tests: {
        Row: {
          applied_by: string | null
          apply_attempts: number | null
          completed_at: string | null
          completed_reason: string | null
          confidence_at_completion: number | null
          config: Json
          consecutive_confident_evals: number
          created_at: string
          drift_acknowledged_at: string | null
          escolha_em: string | null
          escolha_por: string | null
          escolha_variant_id: string | null
          grace_expires_at: string | null
          id: string
          last_applied_variant_id: string | null
          last_apply_error: string | null
          name: string
          original_thumbnail_url: string
          original_title: string | null
          parent_test_id: string | null
          paused_at: string | null
          playoff_start_after: string | null
          playoff_test_id: string | null
          queue_start_after: string | null
          regra_duracao: string
          restore_seq: number
          restore_status: Json | null
          result_metadata: Json | null
          revert_expires_at: string | null
          round_number: number
          site_id: string
          source_pipeline_id: string | null
          started_at: string | null
          status: string
          status_note: string | null
          test_type: string
          updated_at: string
          winner_applied_at: string | null
          winner_variant_id: string | null
          youtube_video_id: string
        }
        Insert: {
          applied_by?: string | null
          apply_attempts?: number | null
          completed_at?: string | null
          completed_reason?: string | null
          confidence_at_completion?: number | null
          config?: Json
          consecutive_confident_evals?: number
          created_at?: string
          drift_acknowledged_at?: string | null
          escolha_em?: string | null
          escolha_por?: string | null
          escolha_variant_id?: string | null
          grace_expires_at?: string | null
          id?: string
          last_applied_variant_id?: string | null
          last_apply_error?: string | null
          name: string
          original_thumbnail_url: string
          original_title?: string | null
          parent_test_id?: string | null
          paused_at?: string | null
          playoff_start_after?: string | null
          playoff_test_id?: string | null
          queue_start_after?: string | null
          regra_duracao?: string
          restore_seq?: number
          restore_status?: Json | null
          result_metadata?: Json | null
          revert_expires_at?: string | null
          round_number?: number
          site_id: string
          source_pipeline_id?: string | null
          started_at?: string | null
          status?: string
          status_note?: string | null
          test_type?: string
          updated_at?: string
          winner_applied_at?: string | null
          winner_variant_id?: string | null
          youtube_video_id: string
        }
        Update: {
          applied_by?: string | null
          apply_attempts?: number | null
          completed_at?: string | null
          completed_reason?: string | null
          confidence_at_completion?: number | null
          config?: Json
          consecutive_confident_evals?: number
          created_at?: string
          drift_acknowledged_at?: string | null
          escolha_em?: string | null
          escolha_por?: string | null
          escolha_variant_id?: string | null
          grace_expires_at?: string | null
          id?: string
          last_applied_variant_id?: string | null
          last_apply_error?: string | null
          name?: string
          original_thumbnail_url?: string
          original_title?: string | null
          parent_test_id?: string | null
          paused_at?: string | null
          playoff_start_after?: string | null
          playoff_test_id?: string | null
          queue_start_after?: string | null
          regra_duracao?: string
          restore_seq?: number
          restore_status?: Json | null
          result_metadata?: Json | null
          revert_expires_at?: string | null
          round_number?: number
          site_id?: string
          source_pipeline_id?: string | null
          started_at?: string | null
          status?: string
          status_note?: string | null
          test_type?: string
          updated_at?: string
          winner_applied_at?: string | null
          winner_variant_id?: string | null
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ab_tests_escolha_variant_id_fkey"
            columns: ["escolha_variant_id"]
            isOneToOne: false
            referencedRelation: "ab_test_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ab_tests_parent_test_id_fkey"
            columns: ["parent_test_id"]
            isOneToOne: false
            referencedRelation: "ab_tests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ab_tests_playoff_test_id_fkey"
            columns: ["playoff_test_id"]
            isOneToOne: false
            referencedRelation: "ab_tests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ab_tests_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ab_tests_source_pipeline_id_fkey"
            columns: ["source_pipeline_id"]
            isOneToOne: false
            referencedRelation: "content_pipeline"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ab_tests_winner_variant_fk"
            columns: ["winner_variant_id"]
            isOneToOne: false
            referencedRelation: "ab_test_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ab_tests_youtube_video_id_fkey"
            columns: ["youtube_video_id"]
            isOneToOne: false
            referencedRelation: "youtube_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      ad_campaigns: {
        Row: {
          advertiser: string | null
          app_id: string
          audience: Json | null
          brand_color: string
          budget_cents: number | null
          clicks_delivered: number | null
          clicks_target: number | null
          created_at: string | null
          format: string
          id: string
          impressions_delivered: number | null
          impressions_target: number | null
          limits: Json | null
          logo_url: string | null
          name: string
          pacing_strategy: string
          pricing_model: string
          pricing_value: number | null
          priority: number | null
          schedule_end: string | null
          schedule_start: string | null
          spent_cents: number
          status: string
          target_categories: string[] | null
          type: string
          updated_at: string | null
          variant_group: string | null
          variant_weight: number
        }
        Insert: {
          advertiser?: string | null
          app_id?: string
          audience?: Json | null
          brand_color?: string
          budget_cents?: number | null
          clicks_delivered?: number | null
          clicks_target?: number | null
          created_at?: string | null
          format?: string
          id?: string
          impressions_delivered?: number | null
          impressions_target?: number | null
          limits?: Json | null
          logo_url?: string | null
          name: string
          pacing_strategy?: string
          pricing_model?: string
          pricing_value?: number | null
          priority?: number | null
          schedule_end?: string | null
          schedule_start?: string | null
          spent_cents?: number
          status?: string
          target_categories?: string[] | null
          type?: string
          updated_at?: string | null
          variant_group?: string | null
          variant_weight?: number
        }
        Update: {
          advertiser?: string | null
          app_id?: string
          audience?: Json | null
          brand_color?: string
          budget_cents?: number | null
          clicks_delivered?: number | null
          clicks_target?: number | null
          created_at?: string | null
          format?: string
          id?: string
          impressions_delivered?: number | null
          impressions_target?: number | null
          limits?: Json | null
          logo_url?: string | null
          name?: string
          pacing_strategy?: string
          pricing_model?: string
          pricing_value?: number | null
          priority?: number | null
          schedule_end?: string | null
          schedule_start?: string | null
          spent_cents?: number
          status?: string
          target_categories?: string[] | null
          type?: string
          updated_at?: string | null
          variant_group?: string | null
          variant_weight?: number
        }
        Relationships: []
      }
      ad_events: {
        Row: {
          ad_id: string | null
          app_id: string
          created_at: string
          event_type: string
          id: string
          site_id: string | null
          slot_id: string
          user_hash: string
        }
        Insert: {
          ad_id?: string | null
          app_id: string
          created_at?: string
          event_type: string
          id?: string
          site_id?: string | null
          slot_id: string
          user_hash: string
        }
        Update: {
          ad_id?: string | null
          app_id?: string
          created_at?: string
          event_type?: string
          id?: string
          site_id?: string | null
          slot_id?: string
          user_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "ad_events_ad_id_fkey"
            columns: ["ad_id"]
            isOneToOne: false
            referencedRelation: "ad_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ad_events_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      ad_inquiries: {
        Row: {
          admin_notes: string | null
          app_id: string
          budget: string | null
          company: string | null
          consent_processing: boolean
          consent_version: string
          contacted_at: string | null
          converted_at: string | null
          email: string
          id: string
          ip: unknown
          message: string
          name: string
          preferred_slots: string[] | null
          status: string
          submitted_at: string
          user_agent: string | null
          website: string | null
        }
        Insert: {
          admin_notes?: string | null
          app_id?: string
          budget?: string | null
          company?: string | null
          consent_processing?: boolean
          consent_version: string
          contacted_at?: string | null
          converted_at?: string | null
          email: string
          id?: string
          ip?: unknown
          message: string
          name: string
          preferred_slots?: string[] | null
          status?: string
          submitted_at?: string
          user_agent?: string | null
          website?: string | null
        }
        Update: {
          admin_notes?: string | null
          app_id?: string
          budget?: string | null
          company?: string | null
          consent_processing?: boolean
          consent_version?: string
          contacted_at?: string | null
          converted_at?: string | null
          email?: string
          id?: string
          ip?: unknown
          message?: string
          name?: string
          preferred_slots?: string[] | null
          status?: string
          submitted_at?: string
          user_agent?: string | null
          website?: string | null
        }
        Relationships: []
      }
      ad_media: {
        Row: {
          app_id: string
          created_at: string | null
          file_name: string
          id: string
          mime_type: string | null
          public_url: string
          size_bytes: number | null
          storage_path: string | null
        }
        Insert: {
          app_id?: string
          created_at?: string | null
          file_name: string
          id?: string
          mime_type?: string | null
          public_url: string
          size_bytes?: number | null
          storage_path?: string | null
        }
        Update: {
          app_id?: string
          created_at?: string | null
          file_name?: string
          id?: string
          mime_type?: string | null
          public_url?: string
          size_bytes?: number | null
          storage_path?: string | null
        }
        Relationships: []
      }
      ad_placeholders: {
        Row: {
          app_id: string
          body: string
          brand_color: string
          cta_text: string
          cta_url: string
          dismiss_after_ms: number
          headline: string
          image_url: string | null
          is_enabled: boolean
          logo_url: string | null
          slot_id: string
          updated_at: string | null
        }
        Insert: {
          app_id?: string
          body?: string
          brand_color?: string
          cta_text?: string
          cta_url?: string
          dismiss_after_ms?: number
          headline?: string
          image_url?: string | null
          is_enabled?: boolean
          logo_url?: string | null
          slot_id: string
          updated_at?: string | null
        }
        Update: {
          app_id?: string
          body?: string
          brand_color?: string
          cta_text?: string
          cta_url?: string
          dismiss_after_ms?: number
          headline?: string
          image_url?: string | null
          is_enabled?: boolean
          logo_url?: string | null
          slot_id?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      ad_revenue_daily: {
        Row: {
          clicks: number
          currency: string
          date: string
          earnings_cents: number
          fill_rate: number | null
          impressions: number
          page_views: number
          raw_data: Json | null
          site_id: string
          slot_key: string
          source: string
          synced_at: string
        }
        Insert: {
          clicks?: number
          currency?: string
          date: string
          earnings_cents?: number
          fill_rate?: number | null
          impressions?: number
          page_views?: number
          raw_data?: Json | null
          site_id: string
          slot_key: string
          source: string
          synced_at?: string
        }
        Update: {
          clicks?: number
          currency?: string
          date?: string
          earnings_cents?: number
          fill_rate?: number | null
          impressions?: number
          page_views?: number
          raw_data?: Json | null
          site_id?: string
          slot_key?: string
          source?: string
          synced_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ad_revenue_daily_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      ad_slot_config: {
        Row: {
          accepted_types: string[]
          aspect_ratio: string
          cooldown_ms: number
          cpa_enabled: boolean
          created_at: string
          google_enabled: boolean
          house_enabled: boolean
          iab_size: string | null
          label: string
          max_per_day: number
          max_per_session: number
          mobile_behavior: string
          network_adapters_order: string[]
          network_config: Json
          site_id: string
          slot_key: string
          template_enabled: boolean
          updated_at: string
          zone: string
        }
        Insert: {
          accepted_types?: string[]
          aspect_ratio?: string
          cooldown_ms?: number
          cpa_enabled?: boolean
          created_at?: string
          google_enabled?: boolean
          house_enabled?: boolean
          iab_size?: string | null
          label: string
          max_per_day?: number
          max_per_session?: number
          mobile_behavior?: string
          network_adapters_order?: string[]
          network_config?: Json
          site_id: string
          slot_key: string
          template_enabled?: boolean
          updated_at?: string
          zone: string
        }
        Update: {
          accepted_types?: string[]
          aspect_ratio?: string
          cooldown_ms?: number
          cpa_enabled?: boolean
          created_at?: string
          google_enabled?: boolean
          house_enabled?: boolean
          iab_size?: string | null
          label?: string
          max_per_day?: number
          max_per_session?: number
          mobile_behavior?: string
          network_adapters_order?: string[]
          network_config?: Json
          site_id?: string
          slot_key?: string
          template_enabled?: boolean
          updated_at?: string
          zone?: string
        }
        Relationships: [
          {
            foreignKeyName: "ad_slot_config_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      ad_slot_creatives: {
        Row: {
          body: string | null
          campaign_id: string
          created_at: string | null
          cta_text: string | null
          cta_url: string | null
          dismiss_seconds: number | null
          id: string
          image_aspect_ratio: string | null
          image_height: number | null
          image_url: string | null
          image_width: number | null
          interaction: string
          locale: string
          slot_key: string
          title: string | null
        }
        Insert: {
          body?: string | null
          campaign_id: string
          created_at?: string | null
          cta_text?: string | null
          cta_url?: string | null
          dismiss_seconds?: number | null
          id?: string
          image_aspect_ratio?: string | null
          image_height?: number | null
          image_url?: string | null
          image_width?: number | null
          interaction?: string
          locale?: string
          slot_key: string
          title?: string | null
        }
        Update: {
          body?: string | null
          campaign_id?: string
          created_at?: string | null
          cta_text?: string | null
          cta_url?: string | null
          dismiss_seconds?: number | null
          id?: string
          image_aspect_ratio?: string | null
          image_height?: number | null
          image_url?: string | null
          image_width?: number | null
          interaction?: string
          locale?: string
          slot_key?: string
          title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ad_slot_creatives_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "ad_campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      ad_slot_metrics: {
        Row: {
          app_id: string
          campaign_id: string
          clicks: number | null
          date: string
          id: string
          impressions: number | null
          slot_key: string
        }
        Insert: {
          app_id?: string
          campaign_id: string
          clicks?: number | null
          date?: string
          id?: string
          impressions?: number | null
          slot_key: string
        }
        Update: {
          app_id?: string
          campaign_id?: string
          clicks?: number | null
          date?: string
          id?: string
          impressions?: number | null
          slot_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "ad_slot_metrics_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "ad_campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      audio_asset_usage: {
        Row: {
          audio_asset_id: string
          created_at: string
          id: string
          notes: string | null
          pipeline_item_id: string
          scene_number: number | null
          site_id: string
          usage_type: string
        }
        Insert: {
          audio_asset_id: string
          created_at?: string
          id?: string
          notes?: string | null
          pipeline_item_id: string
          scene_number?: number | null
          site_id: string
          usage_type?: string
        }
        Update: {
          audio_asset_id?: string
          created_at?: string
          id?: string
          notes?: string | null
          pipeline_item_id?: string
          scene_number?: number | null
          site_id?: string
          usage_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "audio_asset_usage_audio_asset_id_fkey"
            columns: ["audio_asset_id"]
            isOneToOne: false
            referencedRelation: "audio_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audio_asset_usage_pipeline_item_id_fkey"
            columns: ["pipeline_item_id"]
            isOneToOne: false
            referencedRelation: "content_pipeline"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audio_asset_usage_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      audio_assets: {
        Row: {
          artist: string | null
          artlist_url: string | null
          asset_id: string
          bpm: number | null
          category: string | null
          created_at: string
          duration_seconds: number | null
          energy: number | null
          genre: string | null
          id: string
          instruments: string[]
          metadata: Json
          mood: string[]
          music_key: string | null
          original_filename: string
          priority: string | null
          renamed_to: string | null
          reusable: boolean
          reuse_scenarios: string[]
          search_vector: unknown
          sha256: string | null
          site_id: string
          source: string
          status: string
          subcategory: string | null
          tags: string[]
          tempo_feel: string | null
          time_signature: string | null
          track_name: string | null
          type: string
          updated_at: string
          use_cases: string[]
          version: number
        }
        Insert: {
          artist?: string | null
          artlist_url?: string | null
          asset_id: string
          bpm?: number | null
          category?: string | null
          created_at?: string
          duration_seconds?: number | null
          energy?: number | null
          genre?: string | null
          id?: string
          instruments?: string[]
          metadata?: Json
          mood?: string[]
          music_key?: string | null
          original_filename: string
          priority?: string | null
          renamed_to?: string | null
          reusable?: boolean
          reuse_scenarios?: string[]
          search_vector?: unknown
          sha256?: string | null
          site_id: string
          source?: string
          status?: string
          subcategory?: string | null
          tags?: string[]
          tempo_feel?: string | null
          time_signature?: string | null
          track_name?: string | null
          type: string
          updated_at?: string
          use_cases?: string[]
          version?: number
        }
        Update: {
          artist?: string | null
          artlist_url?: string | null
          asset_id?: string
          bpm?: number | null
          category?: string | null
          created_at?: string
          duration_seconds?: number | null
          energy?: number | null
          genre?: string | null
          id?: string
          instruments?: string[]
          metadata?: Json
          mood?: string[]
          music_key?: string | null
          original_filename?: string
          priority?: string | null
          renamed_to?: string | null
          reusable?: boolean
          reuse_scenarios?: string[]
          search_vector?: unknown
          sha256?: string | null
          site_id?: string
          source?: string
          status?: string
          subcategory?: string | null
          tags?: string[]
          tempo_feel?: string | null
          time_signature?: string | null
          track_name?: string | null
          type?: string
          updated_at?: string
          use_cases?: string[]
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "audio_assets_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      audio_import_log: {
        Row: {
          created_at: string
          created_count: number
          diff_log: Json | null
          error_count: number
          errors: Json | null
          id: string
          imported_by: string | null
          schema_version: string | null
          site_id: string
          skipped_count: number
          source: string
          status: string
          total_items: number
          updated_count: number
        }
        Insert: {
          created_at?: string
          created_count?: number
          diff_log?: Json | null
          error_count?: number
          errors?: Json | null
          id?: string
          imported_by?: string | null
          schema_version?: string | null
          site_id: string
          skipped_count?: number
          source: string
          status: string
          total_items: number
          updated_count?: number
        }
        Update: {
          created_at?: string
          created_count?: number
          diff_log?: Json | null
          error_count?: number
          errors?: Json | null
          id?: string
          imported_by?: string | null
          schema_version?: string | null
          site_id?: string
          skipped_count?: number
          source?: string
          status?: string
          total_items?: number
          updated_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "audio_import_log_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          actor_user_id: string | null
          after_data: Json | null
          before_data: Json | null
          created_at: string
          id: string
          ip: unknown
          org_id: string | null
          resource_id: string | null
          resource_type: string
          site_id: string | null
          user_agent: string | null
        }
        Insert: {
          action: string
          actor_user_id?: string | null
          after_data?: Json | null
          before_data?: Json | null
          created_at?: string
          id?: string
          ip?: unknown
          org_id?: string | null
          resource_id?: string | null
          resource_type: string
          site_id?: string | null
          user_agent?: string | null
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          after_data?: Json | null
          before_data?: Json | null
          created_at?: string
          id?: string
          ip?: unknown
          org_id?: string | null
          resource_id?: string | null
          resource_type?: string
          site_id?: string | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_log_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      author_about_translations: {
        Row: {
          about_compiled: string | null
          about_cta_links: Json | null
          about_md: string | null
          author_id: string
          bio: string | null
          created_at: string
          headline: string | null
          id: string
          locale: string
          photo_caption: string | null
          photo_location: string | null
          subtitle: string | null
          updated_at: string
        }
        Insert: {
          about_compiled?: string | null
          about_cta_links?: Json | null
          about_md?: string | null
          author_id: string
          bio?: string | null
          created_at?: string
          headline?: string | null
          id?: string
          locale: string
          photo_caption?: string | null
          photo_location?: string | null
          subtitle?: string | null
          updated_at?: string
        }
        Update: {
          about_compiled?: string | null
          about_cta_links?: Json | null
          about_md?: string | null
          author_id?: string
          bio?: string | null
          created_at?: string
          headline?: string | null
          id?: string
          locale?: string
          photo_caption?: string | null
          photo_location?: string | null
          subtitle?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "author_about_translations_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "authors"
            referencedColumns: ["id"]
          },
        ]
      }
      authors: {
        Row: {
          about_photo_url: string | null
          avatar_color: string | null
          avatar_url: string | null
          bio: string | null
          bio_md: string | null
          created_at: string
          display_name: string | null
          id: string
          is_default: boolean | null
          name: string
          site_id: string | null
          slug: string
          social_links: Json | null
          sort_order: number | null
          updated_at: string
          user_id: string | null
        }
        Insert: {
          about_photo_url?: string | null
          avatar_color?: string | null
          avatar_url?: string | null
          bio?: string | null
          bio_md?: string | null
          created_at?: string
          display_name?: string | null
          id?: string
          is_default?: boolean | null
          name: string
          site_id?: string | null
          slug: string
          social_links?: Json | null
          sort_order?: number | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          about_photo_url?: string | null
          avatar_color?: string | null
          avatar_url?: string | null
          bio?: string | null
          bio_md?: string | null
          created_at?: string
          display_name?: string | null
          id?: string
          is_default?: boolean | null
          name?: string
          site_id?: string | null
          slug?: string
          social_links?: Json | null
          sort_order?: number | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "authors_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      blog_cadence: {
        Row: {
          cadence_days: number
          cadence_paused: boolean
          cadence_start_date: string | null
          id: string
          last_published_at: string | null
          locale: string
          preferred_send_time: string
          site_id: string
        }
        Insert: {
          cadence_days?: number
          cadence_paused?: boolean
          cadence_start_date?: string | null
          id?: string
          last_published_at?: string | null
          locale: string
          preferred_send_time?: string
          site_id: string
        }
        Update: {
          cadence_days?: number
          cadence_paused?: boolean
          cadence_start_date?: string | null
          id?: string
          last_published_at?: string | null
          locale?: string
          preferred_send_time?: string
          site_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "blog_cadence_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      blog_posts: {
        Row: {
          author_id: string
          canonical_url: string | null
          category: string | null
          continues_in_next: boolean
          cover_image_url: string | null
          created_at: string
          created_by: string | null
          distribution_plan: Json
          id: string
          include_in_newsletter: boolean
          is_featured: boolean
          link_group_id: string | null
          locale: string
          owner_user_id: string | null
          previous_post_id: string | null
          published_at: string | null
          queue_position: number | null
          read_complete_count: number
          rss_included: boolean
          scheduled_at: string | null
          scheduled_for: string | null
          search_indexable: boolean
          site_id: string | null
          slot_date: string | null
          social_config: Json | null
          status: Database["public"]["Enums"]["post_status"]
          tag_id: string | null
          updated_at: string
          updated_by: string | null
          view_count: number
        }
        Insert: {
          author_id: string
          canonical_url?: string | null
          category?: string | null
          continues_in_next?: boolean
          cover_image_url?: string | null
          created_at?: string
          created_by?: string | null
          distribution_plan?: Json
          id?: string
          include_in_newsletter?: boolean
          is_featured?: boolean
          link_group_id?: string | null
          locale?: string
          owner_user_id?: string | null
          previous_post_id?: string | null
          published_at?: string | null
          queue_position?: number | null
          read_complete_count?: number
          rss_included?: boolean
          scheduled_at?: string | null
          scheduled_for?: string | null
          search_indexable?: boolean
          site_id?: string | null
          slot_date?: string | null
          social_config?: Json | null
          status?: Database["public"]["Enums"]["post_status"]
          tag_id?: string | null
          updated_at?: string
          updated_by?: string | null
          view_count?: number
        }
        Update: {
          author_id?: string
          canonical_url?: string | null
          category?: string | null
          continues_in_next?: boolean
          cover_image_url?: string | null
          created_at?: string
          created_by?: string | null
          distribution_plan?: Json
          id?: string
          include_in_newsletter?: boolean
          is_featured?: boolean
          link_group_id?: string | null
          locale?: string
          owner_user_id?: string | null
          previous_post_id?: string | null
          published_at?: string | null
          queue_position?: number | null
          read_complete_count?: number
          rss_included?: boolean
          scheduled_at?: string | null
          scheduled_for?: string | null
          search_indexable?: boolean
          site_id?: string | null
          slot_date?: string | null
          social_config?: Json | null
          status?: Database["public"]["Enums"]["post_status"]
          tag_id?: string | null
          updated_at?: string
          updated_by?: string | null
          view_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "blog_posts_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "authors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blog_posts_previous_post_id_fkey"
            columns: ["previous_post_id"]
            isOneToOne: false
            referencedRelation: "blog_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blog_posts_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blog_posts_tag_id_fkey"
            columns: ["tag_id"]
            isOneToOne: false
            referencedRelation: "blog_tags"
            referencedColumns: ["id"]
          },
        ]
      }
      blog_tags: {
        Row: {
          badge: string | null
          color: string
          color_dark: string | null
          created_at: string
          id: string
          name: string
          name_translations: Json
          site_id: string
          slug: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          badge?: string | null
          color?: string
          color_dark?: string | null
          created_at?: string
          id?: string
          name: string
          name_translations?: Json
          site_id: string
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          badge?: string | null
          color?: string
          color_dark?: string | null
          created_at?: string
          id?: string
          name?: string
          name_translations?: Json
          site_id?: string
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "blog_tags_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      blog_translations: {
        Row: {
          colophon: string | null
          content_compiled: string | null
          content_html: string | null
          content_json: Json | null
          content_mdx: string | null
          content_toc: Json
          cover_image_url: string | null
          created_at: string
          excerpt: string | null
          id: string
          key_points: string[] | null
          locale: string
          meta_description: string | null
          meta_title: string | null
          notes: string[] | null
          og_image_url: string | null
          post_id: string
          pull_quote: string | null
          reading_time_min: number
          seo_extras: Json | null
          slug: string
          title: string
          updated_at: string
        }
        Insert: {
          colophon?: string | null
          content_compiled?: string | null
          content_html?: string | null
          content_json?: Json | null
          content_mdx?: string | null
          content_toc?: Json
          cover_image_url?: string | null
          created_at?: string
          excerpt?: string | null
          id?: string
          key_points?: string[] | null
          locale: string
          meta_description?: string | null
          meta_title?: string | null
          notes?: string[] | null
          og_image_url?: string | null
          post_id: string
          pull_quote?: string | null
          reading_time_min?: number
          seo_extras?: Json | null
          slug: string
          title: string
          updated_at?: string
        }
        Update: {
          colophon?: string | null
          content_compiled?: string | null
          content_html?: string | null
          content_json?: Json | null
          content_mdx?: string | null
          content_toc?: Json
          cover_image_url?: string | null
          created_at?: string
          excerpt?: string | null
          id?: string
          key_points?: string[] | null
          locale?: string
          meta_description?: string | null
          meta_title?: string | null
          notes?: string[] | null
          og_image_url?: string | null
          post_id?: string
          pull_quote?: string | null
          reading_time_min?: number
          seo_extras?: Json | null
          slug?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "blog_translations_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "blog_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      broll_import_log: {
        Row: {
          created_at: string
          created_count: number
          diff_log: Json | null
          error_count: number
          errors: Json | null
          id: string
          imported_by: string | null
          schema_version: string | null
          site_id: string
          skipped_count: number
          source: string
          status: string
          total_items: number
          updated_count: number
        }
        Insert: {
          created_at?: string
          created_count?: number
          diff_log?: Json | null
          error_count?: number
          errors?: Json | null
          id?: string
          imported_by?: string | null
          schema_version?: string | null
          site_id: string
          skipped_count?: number
          source: string
          status: string
          total_items: number
          updated_count?: number
        }
        Update: {
          created_at?: string
          created_count?: number
          diff_log?: Json | null
          error_count?: number
          errors?: Json | null
          id?: string
          imported_by?: string | null
          schema_version?: string | null
          site_id?: string
          skipped_count?: number
          source?: string
          status?: string
          total_items?: number
          updated_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "broll_import_log_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      broll_library: {
        Row: {
          asset_id: string
          bitrate_kbps: number | null
          captured_at: string | null
          category: string | null
          codec: string | null
          color_profile: string | null
          created_at: string
          description: string | null
          duration_seconds: number | null
          file_size_bytes: number | null
          fps: number | null
          has_audio: boolean
          height: number | null
          id: string
          location: string | null
          metadata: Json
          original_filename: string
          proxy_url: string | null
          renamed_to: string | null
          resolution: string
          reusable: boolean
          search_vector: unknown
          sha256: string | null
          site_id: string
          source: string
          source_type: string
          status: string
          storage_url: string | null
          subcategory: string | null
          tags: string[]
          thumbnail_url: string | null
          type: string
          updated_at: string
          version: number
          width: number | null
        }
        Insert: {
          asset_id: string
          bitrate_kbps?: number | null
          captured_at?: string | null
          category?: string | null
          codec?: string | null
          color_profile?: string | null
          created_at?: string
          description?: string | null
          duration_seconds?: number | null
          file_size_bytes?: number | null
          fps?: number | null
          has_audio?: boolean
          height?: number | null
          id?: string
          location?: string | null
          metadata?: Json
          original_filename: string
          proxy_url?: string | null
          renamed_to?: string | null
          resolution?: string
          reusable?: boolean
          search_vector?: unknown
          sha256?: string | null
          site_id: string
          source?: string
          source_type?: string
          status?: string
          storage_url?: string | null
          subcategory?: string | null
          tags?: string[]
          thumbnail_url?: string | null
          type?: string
          updated_at?: string
          version?: number
          width?: number | null
        }
        Update: {
          asset_id?: string
          bitrate_kbps?: number | null
          captured_at?: string | null
          category?: string | null
          codec?: string | null
          color_profile?: string | null
          created_at?: string
          description?: string | null
          duration_seconds?: number | null
          file_size_bytes?: number | null
          fps?: number | null
          has_audio?: boolean
          height?: number | null
          id?: string
          location?: string | null
          metadata?: Json
          original_filename?: string
          proxy_url?: string | null
          renamed_to?: string | null
          resolution?: string
          reusable?: boolean
          search_vector?: unknown
          sha256?: string | null
          site_id?: string
          source?: string
          source_type?: string
          status?: string
          storage_url?: string | null
          subcategory?: string | null
          tags?: string[]
          thumbnail_url?: string | null
          type?: string
          updated_at?: string
          version?: number
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "broll_library_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      broll_library_usage: {
        Row: {
          beat_index: number | null
          broll_asset_id: string
          created_at: string
          id: string
          notes: string | null
          pipeline_item_id: string
          site_id: string
          timecode_in: string | null
          timecode_out: string | null
          usage_type: string
        }
        Insert: {
          beat_index?: number | null
          broll_asset_id: string
          created_at?: string
          id?: string
          notes?: string | null
          pipeline_item_id: string
          site_id: string
          timecode_in?: string | null
          timecode_out?: string | null
          usage_type?: string
        }
        Update: {
          beat_index?: number | null
          broll_asset_id?: string
          created_at?: string
          id?: string
          notes?: string | null
          pipeline_item_id?: string
          site_id?: string
          timecode_in?: string | null
          timecode_out?: string | null
          usage_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "broll_library_usage_broll_asset_id_fkey"
            columns: ["broll_asset_id"]
            isOneToOne: false
            referencedRelation: "broll_library"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "broll_library_usage_pipeline_item_id_fkey"
            columns: ["pipeline_item_id"]
            isOneToOne: false
            referencedRelation: "content_pipeline"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "broll_library_usage_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_submissions: {
        Row: {
          anonymized_at: string | null
          campaign_id: string
          consent_marketing: boolean
          consent_text_version: string
          download_count: number
          downloaded_at: string | null
          email: string
          id: string
          interest: string | null
          ip: unknown
          locale: string
          name: string | null
          submitted_at: string
          user_agent: string | null
        }
        Insert: {
          anonymized_at?: string | null
          campaign_id: string
          consent_marketing: boolean
          consent_text_version: string
          download_count?: number
          downloaded_at?: string | null
          email: string
          id?: string
          interest?: string | null
          ip?: unknown
          locale: string
          name?: string | null
          submitted_at?: string
          user_agent?: string | null
        }
        Update: {
          anonymized_at?: string | null
          campaign_id?: string
          consent_marketing?: boolean
          consent_text_version?: string
          download_count?: number
          downloaded_at?: string | null
          email?: string
          id?: string
          interest?: string | null
          ip?: unknown
          locale?: string
          name?: string | null
          submitted_at?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "campaign_submissions_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_translations: {
        Row: {
          body_content_md: string | null
          campaign_id: string
          check_mail_text: string
          context_tag: string
          created_at: string
          download_button_label: string
          extras: Json | null
          form_button_label: string
          form_button_loading_label: string
          form_intro_md: string | null
          id: string
          introductory_block_md: string | null
          locale: string
          main_hook_md: string
          meta_description: string | null
          meta_title: string | null
          og_image_url: string | null
          slug: string
          success_headline: string
          success_headline_duplicate: string
          success_subheadline: string
          success_subheadline_duplicate: string
          supporting_argument_md: string | null
          updated_at: string
        }
        Insert: {
          body_content_md?: string | null
          campaign_id: string
          check_mail_text: string
          context_tag: string
          created_at?: string
          download_button_label: string
          extras?: Json | null
          form_button_label?: string
          form_button_loading_label?: string
          form_intro_md?: string | null
          id?: string
          introductory_block_md?: string | null
          locale: string
          main_hook_md: string
          meta_description?: string | null
          meta_title?: string | null
          og_image_url?: string | null
          slug: string
          success_headline: string
          success_headline_duplicate: string
          success_subheadline: string
          success_subheadline_duplicate: string
          supporting_argument_md?: string | null
          updated_at?: string
        }
        Update: {
          body_content_md?: string | null
          campaign_id?: string
          check_mail_text?: string
          context_tag?: string
          created_at?: string
          download_button_label?: string
          extras?: Json | null
          form_button_label?: string
          form_button_loading_label?: string
          form_intro_md?: string | null
          id?: string
          introductory_block_md?: string | null
          locale?: string
          main_hook_md?: string
          meta_description?: string | null
          meta_title?: string | null
          og_image_url?: string | null
          slug?: string
          success_headline?: string
          success_headline_duplicate?: string
          success_subheadline?: string
          success_subheadline_duplicate?: string
          supporting_argument_md?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_translations_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      campaigns: {
        Row: {
          created_at: string
          created_by: string | null
          form_fields: Json
          id: string
          interest: string
          link_group_id: string | null
          locale: string
          owner_user_id: string | null
          pdf_storage_path: string | null
          published_at: string | null
          scheduled_for: string | null
          site_id: string | null
          social_config: Json | null
          status: Database["public"]["Enums"]["post_status"]
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          form_fields?: Json
          id?: string
          interest: string
          link_group_id?: string | null
          locale?: string
          owner_user_id?: string | null
          pdf_storage_path?: string | null
          published_at?: string | null
          scheduled_for?: string | null
          site_id?: string | null
          social_config?: Json | null
          status?: Database["public"]["Enums"]["post_status"]
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          form_fields?: Json
          id?: string
          interest?: string
          link_group_id?: string | null
          locale?: string
          owner_user_id?: string | null
          pdf_storage_path?: string | null
          published_at?: string | null
          scheduled_for?: string | null
          site_id?: string | null
          social_config?: Json | null
          status?: Database["public"]["Enums"]["post_status"]
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "campaigns_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      canvas_format_presets: {
        Row: {
          context: string
          created_at: string
          height: number
          id: string
          name: string
          site_id: string
          sort_order: number
          width: number
        }
        Insert: {
          context?: string
          created_at?: string
          height: number
          id?: string
          name: string
          site_id: string
          sort_order?: number
          width: number
        }
        Update: {
          context?: string
          created_at?: string
          height?: number
          id?: string
          name?: string
          site_id?: string
          sort_order?: number
          width?: number
        }
        Relationships: [
          {
            foreignKeyName: "canvas_format_presets_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      competitor_agenda_lease: {
        Row: {
          expires_at: string
          holder: string
          name: string
        }
        Insert: {
          expires_at: string
          holder: string
          name: string
        }
        Update: {
          expires_at?: string
          holder?: string
          name?: string
        }
        Relationships: []
      }
      competitor_agenda_runs: {
        Row: {
          attempts: number
          detail: Json | null
          done_n: number | null
          duration_ms: number | null
          finished_at: string | null
          left_n: number | null
          period_key: string
          reason: string | null
          runs: number
          started_at: string
          status: string
          task: string
          unfinished_n: number
        }
        Insert: {
          attempts?: number
          detail?: Json | null
          done_n?: number | null
          duration_ms?: number | null
          finished_at?: string | null
          left_n?: number | null
          period_key: string
          reason?: string | null
          runs?: number
          started_at?: string
          status: string
          task: string
          unfinished_n?: number
        }
        Update: {
          attempts?: number
          detail?: Json | null
          done_n?: number | null
          duration_ms?: number | null
          finished_at?: string | null
          left_n?: number | null
          period_key?: string
          reason?: string | null
          runs?: number
          started_at?: string
          status?: string
          task?: string
          unfinished_n?: number
        }
        Relationships: []
      }
      competitor_changes: {
        Row: {
          bookmarked: boolean | null
          change_type: string
          detected_at: string | null
          from_version_id: string | null
          id: string
          new_thumbnail_url: string | null
          new_title: string | null
          old_thumbnail_url: string | null
          old_title: string | null
          precision: string | null
          site_id: string
          to_version_id: string | null
          video_id: string
          view_count_at_change: number | null
          window_end: string | null
          window_start: string | null
        }
        Insert: {
          bookmarked?: boolean | null
          change_type: string
          detected_at?: string | null
          from_version_id?: string | null
          id?: string
          new_thumbnail_url?: string | null
          new_title?: string | null
          old_thumbnail_url?: string | null
          old_title?: string | null
          precision?: string | null
          site_id: string
          to_version_id?: string | null
          video_id: string
          view_count_at_change?: number | null
          window_end?: string | null
          window_start?: string | null
        }
        Update: {
          bookmarked?: boolean | null
          change_type?: string
          detected_at?: string | null
          from_version_id?: string | null
          id?: string
          new_thumbnail_url?: string | null
          new_title?: string | null
          old_thumbnail_url?: string | null
          old_title?: string | null
          precision?: string | null
          site_id?: string
          to_version_id?: string | null
          video_id?: string
          view_count_at_change?: number | null
          window_end?: string | null
          window_start?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "competitor_changes_from_version_id_fkey"
            columns: ["from_version_id"]
            isOneToOne: false
            referencedRelation: "competitor_video_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitor_changes_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitor_changes_to_version_id_fkey"
            columns: ["to_version_id"]
            isOneToOne: false
            referencedRelation: "competitor_video_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitor_changes_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "competitor_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      competitor_channel_hour_map: {
        Row: {
          comments_share: number[]
          comments_sum: number[]
          competitor_channel_id: string
          format: string
          likes_share: number[]
          likes_sum: number[]
          long_comments: number
          long_intervals: number
          long_likes: number
          long_views: number
          month: string
          n_intervals: number[]
          neg_comments_n: number
          neg_comments_sum: number
          neg_likes_n: number
          neg_likes_sum: number
          neg_views_n: number
          neg_views_sum: number
          phase: string
          rule_version: number
          site_id: string
          updated_at: string
          video_days_comments: number
          video_days_likes: number
          video_days_views: number
          videos: number
          views_share: number[]
          views_sum: number[]
        }
        Insert: {
          comments_share: number[]
          comments_sum: number[]
          competitor_channel_id: string
          format: string
          likes_share: number[]
          likes_sum: number[]
          long_comments?: number
          long_intervals?: number
          long_likes?: number
          long_views?: number
          month: string
          n_intervals: number[]
          neg_comments_n?: number
          neg_comments_sum?: number
          neg_likes_n?: number
          neg_likes_sum?: number
          neg_views_n?: number
          neg_views_sum?: number
          phase: string
          rule_version?: number
          site_id: string
          updated_at?: string
          video_days_comments?: number
          video_days_likes?: number
          video_days_views?: number
          videos?: number
          views_share: number[]
          views_sum: number[]
        }
        Update: {
          comments_share?: number[]
          comments_sum?: number[]
          competitor_channel_id?: string
          format?: string
          likes_share?: number[]
          likes_sum?: number[]
          long_comments?: number
          long_intervals?: number
          long_likes?: number
          long_views?: number
          month?: string
          n_intervals?: number[]
          neg_comments_n?: number
          neg_comments_sum?: number
          neg_likes_n?: number
          neg_likes_sum?: number
          neg_views_n?: number
          neg_views_sum?: number
          phase?: string
          rule_version?: number
          site_id?: string
          updated_at?: string
          video_days_comments?: number
          video_days_likes?: number
          video_days_views?: number
          videos?: number
          views_share?: number[]
          views_sum?: number[]
        }
        Relationships: [
          {
            foreignKeyName: "competitor_channel_hour_map_competitor_channel_id_fkey"
            columns: ["competitor_channel_id"]
            isOneToOne: false
            referencedRelation: "competitor_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitor_channel_hour_map_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      competitor_channel_sections: {
        Row: {
          competitor_channel_id: string
          id: number
          observed_at: string
          prev_seen_at: string | null
          raw: Json
          site_id: string
          state_sha256: string
        }
        Insert: {
          competitor_channel_id: string
          id?: never
          observed_at?: string
          prev_seen_at?: string | null
          raw: Json
          site_id: string
          state_sha256: string
        }
        Update: {
          competitor_channel_id?: string
          id?: never
          observed_at?: string
          prev_seen_at?: string | null
          raw?: Json
          site_id?: string
          state_sha256?: string
        }
        Relationships: [
          {
            foreignKeyName: "competitor_channel_sections_competitor_channel_id_fkey"
            columns: ["competitor_channel_id"]
            isOneToOne: false
            referencedRelation: "competitor_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitor_channel_sections_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      competitor_channel_snapshots: {
        Row: {
          competitor_channel_id: string
          id: string
          snapshot_date: string
          subscriber_count: number | null
          subscribers_hidden: boolean | null
          video_count: number | null
          view_count: number | null
        }
        Insert: {
          competitor_channel_id: string
          id?: string
          snapshot_date: string
          subscriber_count?: number | null
          subscribers_hidden?: boolean | null
          video_count?: number | null
          view_count?: number | null
        }
        Update: {
          competitor_channel_id?: string
          id?: string
          snapshot_date?: string
          subscriber_count?: number | null
          subscribers_hidden?: boolean | null
          video_count?: number | null
          view_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "competitor_channel_snapshots_competitor_channel_id_fkey"
            columns: ["competitor_channel_id"]
            isOneToOne: false
            referencedRelation: "competitor_channels"
            referencedColumns: ["id"]
          },
        ]
      }
      competitor_channels: {
        Row: {
          added_at: string | null
          channel_id: string
          channel_name: string
          collection_paused_at: string | null
          collection_paused_by: string | null
          country: string | null
          custom_url: string | null
          description: string | null
          full_sync_completed_at: string | null
          id: string
          last_ok_synced_at: string | null
          last_seen_at: string | null
          last_synced_at: string | null
          miss_first_at: string | null
          miss_streak: number
          missing_since: string | null
          niche: string | null
          published_at: string | null
          removal_decided_at: string | null
          removal_decided_by: string | null
          removal_decision: string | null
          removal_reason: string | null
          removal_requested_at: string | null
          removal_requested_by: string | null
          removal_reter_antes: Json | null
          removal_was_paused: boolean | null
          site_id: string
          subscriber_count: number | null
          subscribers_hidden: boolean | null
          sync_error: string | null
          sync_error_since: string | null
          sync_mode: string
          sync_progress: number
          sync_started_at: string | null
          sync_status: string
          thumbnail_url: string | null
          video_limit: number
          weekly_pass_date: string | null
          youtube_video_count: number | null
        }
        Insert: {
          added_at?: string | null
          channel_id: string
          channel_name?: string
          collection_paused_at?: string | null
          collection_paused_by?: string | null
          country?: string | null
          custom_url?: string | null
          description?: string | null
          full_sync_completed_at?: string | null
          id?: string
          last_ok_synced_at?: string | null
          last_seen_at?: string | null
          last_synced_at?: string | null
          miss_first_at?: string | null
          miss_streak?: number
          missing_since?: string | null
          niche?: string | null
          published_at?: string | null
          removal_decided_at?: string | null
          removal_decided_by?: string | null
          removal_decision?: string | null
          removal_reason?: string | null
          removal_requested_at?: string | null
          removal_requested_by?: string | null
          removal_reter_antes?: Json | null
          removal_was_paused?: boolean | null
          site_id: string
          subscriber_count?: number | null
          subscribers_hidden?: boolean | null
          sync_error?: string | null
          sync_error_since?: string | null
          sync_mode?: string
          sync_progress?: number
          sync_started_at?: string | null
          sync_status?: string
          thumbnail_url?: string | null
          video_limit?: number
          weekly_pass_date?: string | null
          youtube_video_count?: number | null
        }
        Update: {
          added_at?: string | null
          channel_id?: string
          channel_name?: string
          collection_paused_at?: string | null
          collection_paused_by?: string | null
          country?: string | null
          custom_url?: string | null
          description?: string | null
          full_sync_completed_at?: string | null
          id?: string
          last_ok_synced_at?: string | null
          last_seen_at?: string | null
          last_synced_at?: string | null
          miss_first_at?: string | null
          miss_streak?: number
          missing_since?: string | null
          niche?: string | null
          published_at?: string | null
          removal_decided_at?: string | null
          removal_decided_by?: string | null
          removal_decision?: string | null
          removal_reason?: string | null
          removal_requested_at?: string | null
          removal_requested_by?: string | null
          removal_reter_antes?: Json | null
          removal_was_paused?: boolean | null
          site_id?: string
          subscriber_count?: number | null
          subscribers_hidden?: boolean | null
          sync_error?: string | null
          sync_error_since?: string | null
          sync_mode?: string
          sync_progress?: number
          sync_started_at?: string | null
          sync_status?: string
          thumbnail_url?: string | null
          video_limit?: number
          weekly_pass_date?: string | null
          youtube_video_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "competitor_channels_niche_fkey"
            columns: ["site_id", "niche"]
            isOneToOne: false
            referencedRelation: "youtube_niches"
            referencedColumns: ["site_id", "slug"]
          },
          {
            foreignKeyName: "competitor_channels_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      competitor_collection_pauses: {
        Row: {
          competitor_channel_id: string
          id: number
          paused_at: string
          paused_by: string
          reason: string
          resumed_at: string | null
          resumed_by: string | null
          site_id: string
        }
        Insert: {
          competitor_channel_id: string
          id?: never
          paused_at: string
          paused_by: string
          reason?: string
          resumed_at?: string | null
          resumed_by?: string | null
          site_id: string
        }
        Update: {
          competitor_channel_id?: string
          id?: never
          paused_at?: string
          paused_by?: string
          reason?: string
          resumed_at?: string | null
          resumed_by?: string | null
          site_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "competitor_collection_pauses_competitor_channel_id_fkey"
            columns: ["competitor_channel_id"]
            isOneToOne: false
            referencedRelation: "competitor_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitor_collection_pauses_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      competitor_field_versions: {
        Row: {
          competitor_channel_id: string
          field: string
          first_seen_at: string
          id: number
          is_current: boolean
          last_seen_at: string
          precision: string
          site_id: string
          value: Json | null
          value_hash: string
          video_id: string | null
          window_start: string | null
        }
        Insert: {
          competitor_channel_id: string
          field: string
          first_seen_at: string
          id?: never
          is_current?: boolean
          last_seen_at: string
          precision: string
          site_id: string
          value?: Json | null
          value_hash: string
          video_id?: string | null
          window_start?: string | null
        }
        Update: {
          competitor_channel_id?: string
          field?: string
          first_seen_at?: string
          id?: never
          is_current?: boolean
          last_seen_at?: string
          precision?: string
          site_id?: string
          value?: Json | null
          value_hash?: string
          video_id?: string | null
          window_start?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "competitor_field_versions_competitor_channel_id_fkey"
            columns: ["competitor_channel_id"]
            isOneToOne: false
            referencedRelation: "competitor_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitor_field_versions_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitor_field_versions_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "competitor_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      competitor_hour_fold_log: {
        Row: {
          day: string
          folded_at: string
          intervals_clean: number
          intervals_long: number
          site_id: string
          video_id: string
        }
        Insert: {
          day: string
          folded_at?: string
          intervals_clean: number
          intervals_long: number
          site_id: string
          video_id: string
        }
        Update: {
          day?: string
          folded_at?: string
          intervals_clean?: number
          intervals_long?: number
          site_id?: string
          video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "competitor_hour_fold_log_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitor_hour_fold_log_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "competitor_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      competitor_missing_baseline: {
        Row: {
          lines_floor: number
          measured_at: string
          missing_since: string
          site_id: string
          video_id: string
        }
        Insert: {
          lines_floor: number
          measured_at: string
          missing_since: string
          site_id: string
          video_id: string
        }
        Update: {
          lines_floor?: number
          measured_at?: string
          missing_since?: string
          site_id?: string
          video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "competitor_missing_baseline_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitor_missing_baseline_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "competitor_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      competitor_playlist_items: {
        Row: {
          added_at: string | null
          first_seen_at: string
          item_id: string
          note: string | null
          playlist_ref: string
          position: number | null
          privacy: string | null
          removed_after: string | null
          removed_since: string | null
          site_id: string
          video_owner_channel_id: string | null
          video_published_at: string | null
          youtube_video_id: string
        }
        Insert: {
          added_at?: string | null
          first_seen_at: string
          item_id: string
          note?: string | null
          playlist_ref: string
          position?: number | null
          privacy?: string | null
          removed_after?: string | null
          removed_since?: string | null
          site_id: string
          video_owner_channel_id?: string | null
          video_published_at?: string | null
          youtube_video_id: string
        }
        Update: {
          added_at?: string | null
          first_seen_at?: string
          item_id?: string
          note?: string | null
          playlist_ref?: string
          position?: number | null
          privacy?: string | null
          removed_after?: string | null
          removed_since?: string | null
          site_id?: string
          video_owner_channel_id?: string | null
          video_published_at?: string | null
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "competitor_playlist_items_playlist_ref_fkey"
            columns: ["playlist_ref"]
            isOneToOne: false
            referencedRelation: "competitor_playlists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitor_playlist_items_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      competitor_playlist_reads: {
        Row: {
          competitor_channel_id: string
          empty_streak: number
          first_visit_at: string
          last_complete_at: string | null
          last_cycle_at: string | null
          last_reason: string | null
          last_status: string
          last_units: number
          last_visit_at: string
          last_visit_day: string
          list_read_n: number | null
          list_total_results: number | null
          playlists_left: number | null
          sections_empty_streak: number
          site_id: string
        }
        Insert: {
          competitor_channel_id: string
          empty_streak?: number
          first_visit_at: string
          last_complete_at?: string | null
          last_cycle_at?: string | null
          last_reason?: string | null
          last_status: string
          last_units: number
          last_visit_at: string
          last_visit_day: string
          list_read_n?: number | null
          list_total_results?: number | null
          playlists_left?: number | null
          sections_empty_streak?: number
          site_id: string
        }
        Update: {
          competitor_channel_id?: string
          empty_streak?: number
          first_visit_at?: string
          last_complete_at?: string | null
          last_cycle_at?: string | null
          last_reason?: string | null
          last_status?: string
          last_units?: number
          last_visit_at?: string
          last_visit_day?: string
          list_read_n?: number | null
          list_total_results?: number | null
          playlists_left?: number | null
          sections_empty_streak?: number
          site_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "competitor_playlist_reads_competitor_channel_id_fkey"
            columns: ["competitor_channel_id"]
            isOneToOne: true
            referencedRelation: "competitor_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitor_playlist_reads_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      competitor_playlist_versions: {
        Row: {
          id: number
          observed_at: string
          playlist_ref: string
          prev_seen_at: string | null
          raw: Json
          site_id: string
          state_sha256: string
        }
        Insert: {
          id?: never
          observed_at?: string
          playlist_ref: string
          prev_seen_at?: string | null
          raw: Json
          site_id: string
          state_sha256: string
        }
        Update: {
          id?: never
          observed_at?: string
          playlist_ref?: string
          prev_seen_at?: string | null
          raw?: Json
          site_id?: string
          state_sha256?: string
        }
        Relationships: [
          {
            foreignKeyName: "competitor_playlist_versions_playlist_ref_fkey"
            columns: ["playlist_ref"]
            isOneToOne: false
            referencedRelation: "competitor_playlists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitor_playlist_versions_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      competitor_playlists: {
        Row: {
          absent_day: string | null
          competitor_channel_id: string
          first_seen_at: string
          id: string
          item_count: number | null
          items_complete_at: string | null
          items_read_at: string | null
          items_reason: string | null
          items_status: string | null
          last_seen_at: string
          mass_exit_day: string | null
          missing_since: string | null
          playlist_id: string
          privacy: string | null
          published_at: string | null
          site_id: string
          state_sha256: string
          title: string | null
        }
        Insert: {
          absent_day?: string | null
          competitor_channel_id: string
          first_seen_at: string
          id?: string
          item_count?: number | null
          items_complete_at?: string | null
          items_read_at?: string | null
          items_reason?: string | null
          items_status?: string | null
          last_seen_at: string
          mass_exit_day?: string | null
          missing_since?: string | null
          playlist_id: string
          privacy?: string | null
          published_at?: string | null
          site_id: string
          state_sha256: string
          title?: string | null
        }
        Update: {
          absent_day?: string | null
          competitor_channel_id?: string
          first_seen_at?: string
          id?: string
          item_count?: number | null
          items_complete_at?: string | null
          items_read_at?: string | null
          items_reason?: string | null
          items_status?: string | null
          last_seen_at?: string
          mass_exit_day?: string | null
          missing_since?: string | null
          playlist_id?: string
          privacy?: string | null
          published_at?: string | null
          site_id?: string
          state_sha256?: string
          title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "competitor_playlists_competitor_channel_id_fkey"
            columns: ["competitor_channel_id"]
            isOneToOne: false
            referencedRelation: "competitor_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitor_playlists_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      competitor_raw: {
        Row: {
          competitor_channel_id: string
          first_seen_at: string
          id: number
          is_current: boolean
          last_seen_at: string
          raw: Json
          raw_sha256: string
          site_id: string
          video_id: string | null
        }
        Insert: {
          competitor_channel_id: string
          first_seen_at: string
          id?: never
          is_current?: boolean
          last_seen_at: string
          raw: Json
          raw_sha256: string
          site_id: string
          video_id?: string | null
        }
        Update: {
          competitor_channel_id?: string
          first_seen_at?: string
          id?: never
          is_current?: boolean
          last_seen_at?: string
          raw?: Json
          raw_sha256?: string
          site_id?: string
          video_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "competitor_raw_competitor_channel_id_fkey"
            columns: ["competitor_channel_id"]
            isOneToOne: false
            referencedRelation: "competitor_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitor_raw_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitor_raw_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "competitor_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      competitor_readings: {
        Row: {
          analysis: Json
          created_at: string
          evidence: Json
          fmt: string | null
          generated_at: string
          id: string
          model: string
          niche: string | null
          own_video_id: string | null
          sent: Json
          signal_id: string | null
          site_id: string
          task_id: string | null
          task_type: string
          text: Json
          video_id: string | null
        }
        Insert: {
          analysis?: Json
          created_at?: string
          evidence?: Json
          fmt?: string | null
          generated_at: string
          id?: string
          model: string
          niche?: string | null
          own_video_id?: string | null
          sent: Json
          signal_id?: string | null
          site_id: string
          task_id?: string | null
          task_type: string
          text: Json
          video_id?: string | null
        }
        Update: {
          analysis?: Json
          created_at?: string
          evidence?: Json
          fmt?: string | null
          generated_at?: string
          id?: string
          model?: string
          niche?: string | null
          own_video_id?: string | null
          sent?: Json
          signal_id?: string | null
          site_id?: string
          task_id?: string | null
          task_type?: string
          text?: Json
          video_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "competitor_readings_niche_fkey"
            columns: ["site_id", "niche"]
            isOneToOne: false
            referencedRelation: "youtube_niches"
            referencedColumns: ["site_id", "slug"]
          },
          {
            foreignKeyName: "competitor_readings_own_video_id_fkey"
            columns: ["own_video_id"]
            isOneToOne: false
            referencedRelation: "youtube_videos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitor_readings_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitor_readings_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: true
            referencedRelation: "youtube_intelligence_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitor_readings_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "competitor_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      competitor_removed_items: {
        Row: {
          archive_note: string | null
          archive_pending: boolean
          blobs_pending: string[]
          competitor_channel_id: string | null
          decided_at: string
          decided_by: string
          id: number
          kind: string
          marcado_rodado_em: string | null
          missing_since: string | null
          purge_count: number
          return_decided_at: string | null
          return_decision: string | null
          returned_seen_at: string | null
          rows_deleted: Json
          site_id: string
          youtube_id: string
        }
        Insert: {
          archive_note?: string | null
          archive_pending?: boolean
          blobs_pending?: string[]
          competitor_channel_id?: string | null
          decided_at?: string
          decided_by: string
          id?: never
          kind: string
          marcado_rodado_em?: string | null
          missing_since?: string | null
          purge_count?: number
          return_decided_at?: string | null
          return_decision?: string | null
          returned_seen_at?: string | null
          rows_deleted: Json
          site_id: string
          youtube_id: string
        }
        Update: {
          archive_note?: string | null
          archive_pending?: boolean
          blobs_pending?: string[]
          competitor_channel_id?: string | null
          decided_at?: string
          decided_by?: string
          id?: never
          kind?: string
          marcado_rodado_em?: string | null
          missing_since?: string | null
          purge_count?: number
          return_decided_at?: string | null
          return_decision?: string | null
          returned_seen_at?: string | null
          rows_deleted?: Json
          site_id?: string
          youtube_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "competitor_removed_items_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      competitor_settings: {
        Row: {
          channel_limit: number
          series_started_at: string | null
          site_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          channel_limit?: number
          series_started_at?: string | null
          site_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          channel_limit?: number
          series_started_at?: string | null
          site_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "competitor_settings_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: true
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      competitor_user_prefs: {
        Row: {
          niche: string
          site_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          niche?: string
          site_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          niche?: string
          site_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "competitor_user_prefs_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      competitor_video_daily: {
        Row: {
          comments: number | null
          likes: number | null
          snap_date: string
          taken_at: string
          video_id: string
          views: number
        }
        Insert: {
          comments?: number | null
          likes?: number | null
          snap_date: string
          taken_at: string
          video_id: string
          views: number
        }
        Update: {
          comments?: number | null
          likes?: number | null
          snap_date?: string
          taken_at?: string
          video_id?: string
          views?: number
        }
        Relationships: [
          {
            foreignKeyName: "competitor_video_daily_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "competitor_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      competitor_video_daily_antiga: {
        Row: {
          comments: number | null
          likes: number | null
          snap_date: string
          taken_at: string
          video_id: string
          views: number
        }
        Insert: {
          comments?: number | null
          likes?: number | null
          snap_date: string
          taken_at: string
          video_id: string
          views: number
        }
        Update: {
          comments?: number | null
          likes?: number | null
          snap_date?: string
          taken_at?: string
          video_id?: string
          views?: number
        }
        Relationships: []
      }
      competitor_video_early: {
        Row: {
          comments: number | null
          likes: number | null
          site_id: string
          taken_at: string
          video_id: string
          views: number
        }
        Insert: {
          comments?: number | null
          likes?: number | null
          site_id: string
          taken_at: string
          video_id: string
          views: number
        }
        Update: {
          comments?: number | null
          likes?: number | null
          site_id?: string
          taken_at?: string
          video_id?: string
          views?: number
        }
        Relationships: [
          {
            foreignKeyName: "competitor_video_early_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitor_video_early_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "competitor_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      competitor_video_early_antiga: {
        Row: {
          comments: number | null
          likes: number | null
          site_id: string
          taken_at: string
          video_id: string
          views: number
        }
        Insert: {
          comments?: number | null
          likes?: number | null
          site_id: string
          taken_at: string
          video_id: string
          views: number
        }
        Update: {
          comments?: number | null
          likes?: number | null
          site_id?: string
          taken_at?: string
          video_id?: string
          views?: number
        }
        Relationships: []
      }
      competitor_video_hourly: {
        Row: {
          comments: number | null
          hour_slot: string
          likes: number | null
          site_id: string
          taken_at: string
          video_id: string
          views: number
        }
        Insert: {
          comments?: number | null
          hour_slot: string
          likes?: number | null
          site_id: string
          taken_at: string
          video_id: string
          views: number
        }
        Update: {
          comments?: number | null
          hour_slot?: string
          likes?: number | null
          site_id?: string
          taken_at?: string
          video_id?: string
          views?: number
        }
        Relationships: [
          {
            foreignKeyName: "competitor_video_hourly_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitor_video_hourly_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "competitor_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      competitor_video_hourly_antiga: {
        Row: {
          comments: number | null
          hour_slot: string
          likes: number | null
          site_id: string
          taken_at: string
          video_id: string
          views: number
        }
        Insert: {
          comments?: number | null
          hour_slot: string
          likes?: number | null
          site_id: string
          taken_at: string
          video_id: string
          views: number
        }
        Update: {
          comments?: number | null
          hour_slot?: string
          likes?: number | null
          site_id?: string
          taken_at?: string
          video_id?: string
          views?: number
        }
        Relationships: []
      }
      competitor_video_mark_misses: {
        Row: {
          age_base_at: string
          age_days: number
          decided_at: string
          reason: string
          rule_version: number
          since_at: string | null
          site_id: string
          video_id: string
        }
        Insert: {
          age_base_at: string
          age_days: number
          decided_at?: string
          reason: string
          rule_version: number
          since_at?: string | null
          site_id: string
          video_id: string
        }
        Update: {
          age_base_at?: string
          age_days?: number
          decided_at?: string
          reason?: string
          rule_version?: number
          since_at?: string | null
          site_id?: string
          video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "competitor_video_mark_misses_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitor_video_mark_misses_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "competitor_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      competitor_video_marks: {
        Row: {
          age_base_at: string
          age_days: number
          comments: number | null
          comments_disabled: boolean | null
          computed_at: string
          gap_hours: number
          likes: number | null
          likes_hidden: boolean | null
          read_after_at: string
          read_before_at: string
          rule_version: number
          site_id: string
          video_id: string
          views: number
        }
        Insert: {
          age_base_at: string
          age_days: number
          comments?: number | null
          comments_disabled?: boolean | null
          computed_at?: string
          gap_hours: number
          likes?: number | null
          likes_hidden?: boolean | null
          read_after_at: string
          read_before_at: string
          rule_version?: number
          site_id: string
          video_id: string
          views: number
        }
        Update: {
          age_base_at?: string
          age_days?: number
          comments?: number | null
          comments_disabled?: boolean | null
          computed_at?: string
          gap_hours?: number
          likes?: number | null
          likes_hidden?: boolean | null
          read_after_at?: string
          read_before_at?: string
          rule_version?: number
          site_id?: string
          video_id?: string
          views?: number
        }
        Relationships: [
          {
            foreignKeyName: "competitor_video_marks_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitor_video_marks_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "competitor_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      competitor_video_tier_spans: {
        Row: {
          from_date: string
          site_id: string
          tier: string
          to_date: string | null
          video_id: string
        }
        Insert: {
          from_date: string
          site_id: string
          tier: string
          to_date?: string | null
          video_id: string
        }
        Update: {
          from_date?: string
          site_id?: string
          tier?: string
          to_date?: string | null
          video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "competitor_video_tier_spans_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitor_video_tier_spans_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "competitor_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      competitor_video_versions: {
        Row: {
          created_at: string
          field: string
          first_seen_at: string
          has_text: boolean
          id: string
          is_current: boolean
          last_seen_at: string
          precision: string
          thumb_blob_url: string | null
          thumb_dhash: string | null
          thumb_etag: string | null
          thumb_last_modified: string | null
          value_hash: string
          value_text: string | null
          video_id: string
          window_start: string | null
        }
        Insert: {
          created_at?: string
          field: string
          first_seen_at: string
          has_text?: boolean
          id?: string
          is_current?: boolean
          last_seen_at: string
          precision: string
          thumb_blob_url?: string | null
          thumb_dhash?: string | null
          thumb_etag?: string | null
          thumb_last_modified?: string | null
          value_hash: string
          value_text?: string | null
          video_id: string
          window_start?: string | null
        }
        Update: {
          created_at?: string
          field?: string
          first_seen_at?: string
          has_text?: boolean
          id?: string
          is_current?: boolean
          last_seen_at?: string
          precision?: string
          thumb_blob_url?: string | null
          thumb_dhash?: string | null
          thumb_etag?: string | null
          thumb_last_modified?: string | null
          value_hash?: string
          value_text?: string | null
          video_id?: string
          window_start?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "competitor_video_versions_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "competitor_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      competitor_videos: {
        Row: {
          archive_comment_count: number | null
          archive_dropped_at: string | null
          archive_frozen_at: string | null
          archive_like_count: number | null
          archive_stats_at: string | null
          archive_view_count: number | null
          category_id: string | null
          comment_count: number | null
          comments_disabled: boolean | null
          competitor_channel_id: string
          daily_until: string | null
          default_audio_language: string | null
          default_language: string | null
          description_hash: string | null
          discovered_at: string | null
          duration_seconds: number | null
          id: string
          is_short: boolean | null
          last_checked_at: string | null
          last_seen_at: string | null
          like_count: number | null
          likes_hidden: boolean | null
          live_actual_end_at: string | null
          live_actual_start_at: string | null
          live_broadcast_content: string | null
          live_scheduled_start_at: string | null
          miss_first_at: string | null
          miss_streak: number
          missing_since: string | null
          original_thumbnail_url: string | null
          pinned_at: string | null
          pinned_by: string | null
          published_at: string | null
          removal_decided_at: string | null
          removal_decided_by: string | null
          removal_decision: string | null
          series_tier: string | null
          series_tier_since: string | null
          tags: string[] | null
          thumbnail_url: string | null
          title: string | null
          video_id: string
          view_count: number | null
          views_hidden: boolean | null
          was_live: boolean | null
        }
        Insert: {
          archive_comment_count?: number | null
          archive_dropped_at?: string | null
          archive_frozen_at?: string | null
          archive_like_count?: number | null
          archive_stats_at?: string | null
          archive_view_count?: number | null
          category_id?: string | null
          comment_count?: number | null
          comments_disabled?: boolean | null
          competitor_channel_id: string
          daily_until?: string | null
          default_audio_language?: string | null
          default_language?: string | null
          description_hash?: string | null
          discovered_at?: string | null
          duration_seconds?: number | null
          id?: string
          is_short?: boolean | null
          last_checked_at?: string | null
          last_seen_at?: string | null
          like_count?: number | null
          likes_hidden?: boolean | null
          live_actual_end_at?: string | null
          live_actual_start_at?: string | null
          live_broadcast_content?: string | null
          live_scheduled_start_at?: string | null
          miss_first_at?: string | null
          miss_streak?: number
          missing_since?: string | null
          original_thumbnail_url?: string | null
          pinned_at?: string | null
          pinned_by?: string | null
          published_at?: string | null
          removal_decided_at?: string | null
          removal_decided_by?: string | null
          removal_decision?: string | null
          series_tier?: string | null
          series_tier_since?: string | null
          tags?: string[] | null
          thumbnail_url?: string | null
          title?: string | null
          video_id: string
          view_count?: number | null
          views_hidden?: boolean | null
          was_live?: boolean | null
        }
        Update: {
          archive_comment_count?: number | null
          archive_dropped_at?: string | null
          archive_frozen_at?: string | null
          archive_like_count?: number | null
          archive_stats_at?: string | null
          archive_view_count?: number | null
          category_id?: string | null
          comment_count?: number | null
          comments_disabled?: boolean | null
          competitor_channel_id?: string
          daily_until?: string | null
          default_audio_language?: string | null
          default_language?: string | null
          description_hash?: string | null
          discovered_at?: string | null
          duration_seconds?: number | null
          id?: string
          is_short?: boolean | null
          last_checked_at?: string | null
          last_seen_at?: string | null
          like_count?: number | null
          likes_hidden?: boolean | null
          live_actual_end_at?: string | null
          live_actual_start_at?: string | null
          live_broadcast_content?: string | null
          live_scheduled_start_at?: string | null
          miss_first_at?: string | null
          miss_streak?: number
          missing_since?: string | null
          original_thumbnail_url?: string | null
          pinned_at?: string | null
          pinned_by?: string | null
          published_at?: string | null
          removal_decided_at?: string | null
          removal_decided_by?: string | null
          removal_decision?: string | null
          series_tier?: string | null
          series_tier_since?: string | null
          tags?: string[] | null
          thumbnail_url?: string | null
          title?: string | null
          video_id?: string
          view_count?: number | null
          views_hidden?: boolean | null
          was_live?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "competitor_videos_competitor_channel_id_fkey"
            columns: ["competitor_channel_id"]
            isOneToOne: false
            referencedRelation: "competitor_channels"
            referencedColumns: ["id"]
          },
        ]
      }
      consent_texts: {
        Row: {
          category: string
          effective_at: string
          id: string
          locale: string
          superseded_at: string | null
          text_md: string
          version: string
        }
        Insert: {
          category: string
          effective_at?: string
          id: string
          locale?: string
          superseded_at?: string | null
          text_md: string
          version: string
        }
        Update: {
          category?: string
          effective_at?: string
          id?: string
          locale?: string
          superseded_at?: string | null
          text_md?: string
          version?: string
        }
        Relationships: []
      }
      consents: {
        Row: {
          anonymous_id: string | null
          category: string
          consent_text_id: string
          granted: boolean
          granted_at: string
          id: string
          ip: unknown
          site_id: string | null
          user_agent: string | null
          user_id: string | null
          withdrawn_at: string | null
        }
        Insert: {
          anonymous_id?: string | null
          category: string
          consent_text_id: string
          granted: boolean
          granted_at?: string
          id?: string
          ip?: unknown
          site_id?: string | null
          user_agent?: string | null
          user_id?: string | null
          withdrawn_at?: string | null
        }
        Update: {
          anonymous_id?: string | null
          category?: string
          consent_text_id?: string
          granted?: boolean
          granted_at?: string
          id?: string
          ip?: unknown
          site_id?: string | null
          user_agent?: string | null
          user_id?: string | null
          withdrawn_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "consents_consent_text_id_fkey"
            columns: ["consent_text_id"]
            isOneToOne: false
            referencedRelation: "consent_texts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consents_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_page_settings: {
        Row: {
          auto_reply_text: string | null
          created_at: string
          faq_items: Json | null
          form_title: string | null
          hero_subtitle: string | null
          hero_title: string
          id: string
          locale: string
          response_time_text: string | null
          site_id: string
          subject_options: Json | null
          updated_at: string
        }
        Insert: {
          auto_reply_text?: string | null
          created_at?: string
          faq_items?: Json | null
          form_title?: string | null
          hero_subtitle?: string | null
          hero_title?: string
          id?: string
          locale: string
          response_time_text?: string | null
          site_id: string
          subject_options?: Json | null
          updated_at?: string
        }
        Update: {
          auto_reply_text?: string | null
          created_at?: string
          faq_items?: Json | null
          form_title?: string | null
          hero_subtitle?: string | null
          hero_title?: string
          id?: string
          locale?: string
          response_time_text?: string | null
          site_id?: string
          subject_options?: Json | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_page_settings_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_page_visibility: {
        Row: {
          created_at: string
          email_highlight: boolean | null
          handwritten_note: boolean | null
          id: string
          show_avatar: boolean | null
          show_bio: boolean | null
          show_contact_form: boolean | null
          show_faq: boolean | null
          show_hero: boolean | null
          show_marketing_consent: boolean | null
          show_response_badge: boolean | null
          show_social_links: boolean | null
          show_subject_selector: boolean | null
          site_id: string
          social_order: Json | null
          social_visible: Json | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          email_highlight?: boolean | null
          handwritten_note?: boolean | null
          id?: string
          show_avatar?: boolean | null
          show_bio?: boolean | null
          show_contact_form?: boolean | null
          show_faq?: boolean | null
          show_hero?: boolean | null
          show_marketing_consent?: boolean | null
          show_response_badge?: boolean | null
          show_social_links?: boolean | null
          show_subject_selector?: boolean | null
          site_id: string
          social_order?: Json | null
          social_visible?: Json | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          email_highlight?: boolean | null
          handwritten_note?: boolean | null
          id?: string
          show_avatar?: boolean | null
          show_bio?: boolean | null
          show_contact_form?: boolean | null
          show_faq?: boolean | null
          show_hero?: boolean | null
          show_marketing_consent?: boolean | null
          show_response_badge?: boolean | null
          show_social_links?: boolean | null
          show_subject_selector?: boolean | null
          site_id?: string
          social_order?: Json | null
          social_visible?: Json | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_page_visibility_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: true
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_submissions: {
        Row: {
          anonymized_at: string | null
          consent_marketing: boolean
          consent_marketing_text_version: string | null
          consent_processing: boolean
          consent_processing_text_version: string
          email: string
          id: string
          ip: unknown
          message: string
          name: string
          replied_at: string | null
          site_id: string
          subject: string | null
          submitted_at: string
          user_agent: string | null
        }
        Insert: {
          anonymized_at?: string | null
          consent_marketing?: boolean
          consent_marketing_text_version?: string | null
          consent_processing: boolean
          consent_processing_text_version: string
          email: string
          id?: string
          ip?: unknown
          message: string
          name: string
          replied_at?: string | null
          site_id: string
          subject?: string | null
          submitted_at?: string
          user_agent?: string | null
        }
        Update: {
          anonymized_at?: string | null
          consent_marketing?: boolean
          consent_marketing_text_version?: string | null
          consent_processing?: boolean
          consent_processing_text_version?: string
          email?: string
          id?: string
          ip?: unknown
          message?: string
          name?: string
          replied_at?: string | null
          site_id?: string
          subject?: string | null
          submitted_at?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contact_submissions_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      content_events: {
        Row: {
          anonymous_id: string
          city: string | null
          country: string | null
          created_at: string
          dest_url: string | null
          device_type: string | null
          event_type: string
          has_consent: boolean
          id: string
          link_type: string | null
          locale: string | null
          read_depth: number | null
          referrer_src: string | null
          region: string | null
          resource_id: string
          resource_type: string
          session_id: string
          site_id: string
          time_on_page: number | null
          user_agent: string | null
        }
        Insert: {
          anonymous_id: string
          city?: string | null
          country?: string | null
          created_at?: string
          dest_url?: string | null
          device_type?: string | null
          event_type: string
          has_consent?: boolean
          id?: string
          link_type?: string | null
          locale?: string | null
          read_depth?: number | null
          referrer_src?: string | null
          region?: string | null
          resource_id: string
          resource_type: string
          session_id: string
          site_id: string
          time_on_page?: number | null
          user_agent?: string | null
        }
        Update: {
          anonymous_id?: string
          city?: string | null
          country?: string | null
          created_at?: string
          dest_url?: string | null
          device_type?: string | null
          event_type?: string
          has_consent?: boolean
          id?: string
          link_type?: string | null
          locale?: string | null
          read_depth?: number | null
          referrer_src?: string | null
          region?: string | null
          resource_id?: string
          resource_type?: string
          session_id?: string
          site_id?: string
          time_on_page?: number | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "content_events_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      content_metrics: {
        Row: {
          avg_read_depth: number
          avg_time_sec: number
          date: string
          id: string
          reads_complete: number
          referrer_direct: number
          referrer_google: number
          referrer_newsletter: number
          referrer_other: number
          referrer_social: number
          resource_id: string
          resource_type: string
          site_id: string
          unique_views: number
          views: number
        }
        Insert: {
          avg_read_depth?: number
          avg_time_sec?: number
          date: string
          id?: string
          reads_complete?: number
          referrer_direct?: number
          referrer_google?: number
          referrer_newsletter?: number
          referrer_other?: number
          referrer_social?: number
          resource_id: string
          resource_type: string
          site_id: string
          unique_views?: number
          views?: number
        }
        Update: {
          avg_read_depth?: number
          avg_time_sec?: number
          date?: string
          id?: string
          reads_complete?: number
          referrer_direct?: number
          referrer_google?: number
          referrer_newsletter?: number
          referrer_other?: number
          referrer_social?: number
          resource_id?: string
          resource_type?: string
          site_id?: string
          unique_views?: number
          views?: number
        }
        Relationships: [
          {
            foreignKeyName: "content_metrics_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      content_pipeline: {
        Row: {
          archive_reason: string | null
          archived_at: string | null
          assigned_to: string | null
          blog_post_id: string | null
          body_compiled: string | null
          body_content: string | null
          campaign_id: string | null
          category: string | null
          code: string
          cover_image_url: string | null
          created_at: string
          created_by: string | null
          duration_target: number | null
          format: string
          format_metadata: Json
          hook: string | null
          id: string
          is_archived: boolean
          language: string
          materialized_rev_en: number | null
          materialized_rev_pt: number | null
          newsletter_edition_id: string | null
          parent_id: string | null
          priority: number
          production_checklist: Json
          scheduled_at: string | null
          search_vector: unknown
          sections: Json | null
          site_id: string
          social_config: Json | null
          social_post_id: string | null
          sort_order: number
          stage: string
          synopsis: string | null
          tags: string[]
          title_en: string | null
          title_pt: string | null
          updated_at: string
          validation_score: Json
          version: number
          workflow_context: Json | null
          youtube_channel_id: string | null
          youtube_video_id: string | null
        }
        Insert: {
          archive_reason?: string | null
          archived_at?: string | null
          assigned_to?: string | null
          blog_post_id?: string | null
          body_compiled?: string | null
          body_content?: string | null
          campaign_id?: string | null
          category?: string | null
          code: string
          cover_image_url?: string | null
          created_at?: string
          created_by?: string | null
          duration_target?: number | null
          format: string
          format_metadata?: Json
          hook?: string | null
          id?: string
          is_archived?: boolean
          language?: string
          materialized_rev_en?: number | null
          materialized_rev_pt?: number | null
          newsletter_edition_id?: string | null
          parent_id?: string | null
          priority?: number
          production_checklist?: Json
          scheduled_at?: string | null
          search_vector?: unknown
          sections?: Json | null
          site_id: string
          social_config?: Json | null
          social_post_id?: string | null
          sort_order?: number
          stage: string
          synopsis?: string | null
          tags?: string[]
          title_en?: string | null
          title_pt?: string | null
          updated_at?: string
          validation_score?: Json
          version?: number
          workflow_context?: Json | null
          youtube_channel_id?: string | null
          youtube_video_id?: string | null
        }
        Update: {
          archive_reason?: string | null
          archived_at?: string | null
          assigned_to?: string | null
          blog_post_id?: string | null
          body_compiled?: string | null
          body_content?: string | null
          campaign_id?: string | null
          category?: string | null
          code?: string
          cover_image_url?: string | null
          created_at?: string
          created_by?: string | null
          duration_target?: number | null
          format?: string
          format_metadata?: Json
          hook?: string | null
          id?: string
          is_archived?: boolean
          language?: string
          materialized_rev_en?: number | null
          materialized_rev_pt?: number | null
          newsletter_edition_id?: string | null
          parent_id?: string | null
          priority?: number
          production_checklist?: Json
          scheduled_at?: string | null
          search_vector?: unknown
          sections?: Json | null
          site_id?: string
          social_config?: Json | null
          social_post_id?: string | null
          sort_order?: number
          stage?: string
          synopsis?: string | null
          tags?: string[]
          title_en?: string | null
          title_pt?: string | null
          updated_at?: string
          validation_score?: Json
          version?: number
          workflow_context?: Json | null
          youtube_channel_id?: string | null
          youtube_video_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "content_pipeline_blog_post_id_fkey"
            columns: ["blog_post_id"]
            isOneToOne: false
            referencedRelation: "blog_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_pipeline_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_pipeline_newsletter_edition_id_fkey"
            columns: ["newsletter_edition_id"]
            isOneToOne: false
            referencedRelation: "newsletter_editions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_pipeline_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "content_pipeline"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_pipeline_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_pipeline_social_post_id_fkey"
            columns: ["social_post_id"]
            isOneToOne: false
            referencedRelation: "social_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_pipeline_workflow_fk"
            columns: ["format", "stage"]
            isOneToOne: false
            referencedRelation: "pipeline_workflows"
            referencedColumns: ["format", "stage"]
          },
          {
            foreignKeyName: "content_pipeline_youtube_channel_id_fkey"
            columns: ["youtube_channel_id"]
            isOneToOne: false
            referencedRelation: "youtube_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_pipeline_youtube_video_id_fkey"
            columns: ["youtube_video_id"]
            isOneToOne: false
            referencedRelation: "youtube_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      content_pipeline_history: {
        Row: {
          changed_at: string
          changed_by: string | null
          changed_by_key_id: string | null
          event_type: string
          from_value: string | null
          id: string
          pipeline_id: string
          to_value: string | null
        }
        Insert: {
          changed_at?: string
          changed_by?: string | null
          changed_by_key_id?: string | null
          event_type: string
          from_value?: string | null
          id?: string
          pipeline_id: string
          to_value?: string | null
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          changed_by_key_id?: string | null
          event_type?: string
          from_value?: string | null
          id?: string
          pipeline_id?: string
          to_value?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "content_pipeline_history_changed_by_key_id_fkey"
            columns: ["changed_by_key_id"]
            isOneToOne: false
            referencedRelation: "pipeline_api_keys"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_pipeline_history_pipeline_id_fkey"
            columns: ["pipeline_id"]
            isOneToOne: false
            referencedRelation: "content_pipeline"
            referencedColumns: ["id"]
          },
        ]
      }
      cron_config: {
        Row: {
          key: string
          updated_at: string
          value: string
        }
        Insert: {
          key: string
          updated_at?: string
          value: string
        }
        Update: {
          key?: string
          updated_at?: string
          value?: string
        }
        Relationships: []
      }
      cron_health: {
        Row: {
          consecutive_failures: number
          cron_name: string
          last_error: string | null
          last_failure_at: string | null
          last_success_at: string | null
          severity: string
          updated_at: string
        }
        Insert: {
          consecutive_failures?: number
          cron_name: string
          last_error?: string | null
          last_failure_at?: string | null
          last_success_at?: string | null
          severity?: string
          updated_at?: string
        }
        Update: {
          consecutive_failures?: number
          cron_name?: string
          last_error?: string | null
          last_failure_at?: string | null
          last_success_at?: string | null
          severity?: string
          updated_at?: string
        }
        Relationships: []
      }
      cron_runs: {
        Row: {
          duration_ms: number | null
          error: string | null
          id: string
          items_processed: number | null
          job: string
          ran_at: string
          status: string
        }
        Insert: {
          duration_ms?: number | null
          error?: string | null
          id?: string
          items_processed?: number | null
          job: string
          ran_at?: string
          status: string
        }
        Update: {
          duration_ms?: number | null
          error?: string | null
          id?: string
          items_processed?: number | null
          job?: string
          ran_at?: string
          status?: string
        }
        Relationships: []
      }
      fan_interactions: {
        Row: {
          created_at: string | null
          id: string
          interaction_type: string
          link_id: string | null
          platform: string
          post_id: string | null
          raw: Json | null
          site_id: string
          visitor_hash: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          interaction_type: string
          link_id?: string | null
          platform: string
          post_id?: string | null
          raw?: Json | null
          site_id: string
          visitor_hash: string
        }
        Update: {
          created_at?: string | null
          id?: string
          interaction_type?: string
          link_id?: string | null
          platform?: string
          post_id?: string | null
          raw?: Json | null
          site_id?: string
          visitor_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "fan_interactions_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "link_summary_v2"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fan_interactions_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "tracked_links"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fan_interactions_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "social_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fan_interactions_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      forja_heartbeat: {
        Row: {
          capabilities: string[]
          key_id: string | null
          last_poll_at: string
          site_id: string
          updated_at: string
        }
        Insert: {
          capabilities?: string[]
          key_id?: string | null
          last_poll_at: string
          site_id: string
          updated_at?: string
        }
        Update: {
          capabilities?: string[]
          key_id?: string | null
          last_poll_at?: string
          site_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "forja_heartbeat_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: true
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      hashtags: {
        Row: {
          created_at: string
          id: string
          name: string
          site_id: string
          slug: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          site_id: string
          slug: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          site_id?: string
          slug?: string
        }
        Relationships: [
          {
            foreignKeyName: "hashtags_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      instagram_accounts: {
        Row: {
          access_token: string | null
          created_at: string
          display_slots: number
          handle: string
          id: string
          ig_professional_id: string | null
          ig_user_id: string | null
          ig_user_id_source: string
          last_synced_at: string | null
          layout_type: string
          locale: string
          section_subtitle_en: string | null
          section_subtitle_pt: string | null
          section_title_en: string | null
          section_title_pt: string | null
          site_id: string
          sync_enabled: boolean
          token_alert_attempt_at: string | null
          token_alert_sent_at: string | null
          token_error: string | null
          token_error_at: string | null
          token_error_mode: string | null
          token_expires_at: string | null
          token_refreshed_at: string | null
          token_reprobe_at: string | null
          updated_at: string
        }
        Insert: {
          access_token?: string | null
          created_at?: string
          display_slots?: number
          handle: string
          id?: string
          ig_professional_id?: string | null
          ig_user_id?: string | null
          ig_user_id_source?: string
          last_synced_at?: string | null
          layout_type?: string
          locale?: string
          section_subtitle_en?: string | null
          section_subtitle_pt?: string | null
          section_title_en?: string | null
          section_title_pt?: string | null
          site_id: string
          sync_enabled?: boolean
          token_alert_attempt_at?: string | null
          token_alert_sent_at?: string | null
          token_error?: string | null
          token_error_at?: string | null
          token_error_mode?: string | null
          token_expires_at?: string | null
          token_refreshed_at?: string | null
          token_reprobe_at?: string | null
          updated_at?: string
        }
        Update: {
          access_token?: string | null
          created_at?: string
          display_slots?: number
          handle?: string
          id?: string
          ig_professional_id?: string | null
          ig_user_id?: string | null
          ig_user_id_source?: string
          last_synced_at?: string | null
          layout_type?: string
          locale?: string
          section_subtitle_en?: string | null
          section_subtitle_pt?: string | null
          section_title_en?: string | null
          section_title_pt?: string | null
          site_id?: string
          sync_enabled?: boolean
          token_alert_attempt_at?: string | null
          token_alert_sent_at?: string | null
          token_error?: string | null
          token_error_at?: string | null
          token_error_mode?: string | null
          token_expires_at?: string | null
          token_refreshed_at?: string | null
          token_reprobe_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "instagram_accounts_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      instagram_deletion_requests: {
        Row: {
          completed_at: string | null
          confirmation_code: string
          id: string
          ig_user_id: string
          requested_at: string
          site_id: string | null
        }
        Insert: {
          completed_at?: string | null
          confirmation_code: string
          id?: string
          ig_user_id: string
          requested_at?: string
          site_id?: string | null
        }
        Update: {
          completed_at?: string | null
          confirmation_code?: string
          id?: string
          ig_user_id?: string
          requested_at?: string
          site_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "instagram_deletion_requests_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      instagram_feed_slots: {
        Row: {
          account_id: string
          created_at: string
          id: string
          position: number
          post_id: string | null
          updated_at: string
        }
        Insert: {
          account_id: string
          created_at?: string
          id?: string
          position: number
          post_id?: string | null
          updated_at?: string
        }
        Update: {
          account_id?: string
          created_at?: string
          id?: string
          position?: number
          post_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "instagram_feed_slots_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "instagram_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "instagram_feed_slots_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "instagram_accounts_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "instagram_feed_slots_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "instagram_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      instagram_posts: {
        Row: {
          account_id: string
          cached_image_url: string | null
          caption: string | null
          comments_count: number
          created_at: string
          id: string
          ig_media_id: string
          ig_timestamp: string
          like_count: number
          media_type: string
          media_url: string | null
          permalink: string
          thumbnail_url: string | null
          updated_at: string
        }
        Insert: {
          account_id: string
          cached_image_url?: string | null
          caption?: string | null
          comments_count?: number
          created_at?: string
          id?: string
          ig_media_id: string
          ig_timestamp: string
          like_count?: number
          media_type: string
          media_url?: string | null
          permalink: string
          thumbnail_url?: string | null
          updated_at?: string
        }
        Update: {
          account_id?: string
          cached_image_url?: string | null
          caption?: string | null
          comments_count?: number
          created_at?: string
          id?: string
          ig_media_id?: string
          ig_timestamp?: string
          like_count?: number
          media_type?: string
          media_url?: string | null
          permalink?: string
          thumbnail_url?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "instagram_posts_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "instagram_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "instagram_posts_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "instagram_accounts_public"
            referencedColumns: ["id"]
          },
        ]
      }
      instagram_sync_log: {
        Row: {
          account_id: string | null
          completed_at: string | null
          created_at: string
          error_message: string | null
          id: string
          media_cached: number
          mode: string
          posts_found: number
          posts_inserted: number
          posts_updated: number
          site_id: string
          started_at: string
          status: string
        }
        Insert: {
          account_id?: string | null
          completed_at?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          media_cached?: number
          mode: string
          posts_found?: number
          posts_inserted?: number
          posts_updated?: number
          site_id: string
          started_at?: string
          status: string
        }
        Update: {
          account_id?: string | null
          completed_at?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          media_cached?: number
          mode?: string
          posts_found?: number
          posts_inserted?: number
          posts_updated?: number
          site_id?: string
          started_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "instagram_sync_log_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "instagram_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "instagram_sync_log_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "instagram_accounts_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "instagram_sync_log_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      invitations: {
        Row: {
          accepted_at: string | null
          accepted_by_user_id: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          last_sent_at: string
          org_id: string
          resend_count: number
          resent_at: string | null
          revoked_at: string | null
          revoked_by_user_id: string | null
          role: string
          role_scope: string
          site_id: string | null
          token: string
        }
        Insert: {
          accepted_at?: string | null
          accepted_by_user_id?: string | null
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          last_sent_at?: string
          org_id: string
          resend_count?: number
          resent_at?: string | null
          revoked_at?: string | null
          revoked_by_user_id?: string | null
          role: string
          role_scope?: string
          site_id?: string | null
          token: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by_user_id?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          last_sent_at?: string
          org_id?: string
          resend_count?: number
          resent_at?: string | null
          revoked_at?: string | null
          revoked_by_user_id?: string | null
          role?: string
          role_scope?: string
          site_id?: string | null
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "invitations_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invitations_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      kill_switches: {
        Row: {
          created_at: string | null
          enabled: boolean
          id: string
          reason: string | null
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          enabled?: boolean
          id: string
          reason?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          enabled?: boolean
          id?: string
          reason?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      lgpd_migration_backup_v1: {
        Row: {
          backed_up_at: string | null
          row_snapshot: Json
          table_name: string
        }
        Insert: {
          backed_up_at?: string | null
          row_snapshot: Json
          table_name: string
        }
        Update: {
          backed_up_at?: string | null
          row_snapshot?: Json
          table_name?: string
        }
        Relationships: []
      }
      lgpd_requests: {
        Row: {
          blob_deleted_at: string | null
          blob_path: string | null
          blob_uploaded_at: string | null
          cancelled_at: string | null
          completed_at: string | null
          confirmation_token_hash: string | null
          confirmed_at: string | null
          id: string
          metadata: Json
          phase: number | null
          phase_1_completed_at: string | null
          phase_3_completed_at: string | null
          requested_at: string
          scheduled_purge_at: string | null
          status: string
          type: string
          user_id: string | null
        }
        Insert: {
          blob_deleted_at?: string | null
          blob_path?: string | null
          blob_uploaded_at?: string | null
          cancelled_at?: string | null
          completed_at?: string | null
          confirmation_token_hash?: string | null
          confirmed_at?: string | null
          id?: string
          metadata?: Json
          phase?: number | null
          phase_1_completed_at?: string | null
          phase_3_completed_at?: string | null
          requested_at?: string
          scheduled_purge_at?: string | null
          status?: string
          type: string
          user_id?: string | null
        }
        Update: {
          blob_deleted_at?: string | null
          blob_path?: string | null
          blob_uploaded_at?: string | null
          cancelled_at?: string | null
          completed_at?: string | null
          confirmation_token_hash?: string | null
          confirmed_at?: string | null
          id?: string
          metadata?: Json
          phase?: number | null
          phase_1_completed_at?: string | null
          phase_3_completed_at?: string | null
          requested_at?: string
          scheduled_purge_at?: string | null
          status?: string
          type?: string
          user_id?: string | null
        }
        Relationships: []
      }
      link_aggregation_watermark: {
        Row: {
          id: string
          last_processed_at: string
        }
        Insert: {
          id: string
          last_processed_at?: string
        }
        Update: {
          id?: string
          last_processed_at?: string
        }
        Relationships: []
      }
      link_alerts: {
        Row: {
          active: boolean
          alert_type: string
          condition: Json
          created_at: string
          created_by: string | null
          id: string
          last_triggered_at: string | null
          link_id: string
          metric: string
          notify_channels: Json
          site_id: string
        }
        Insert: {
          active?: boolean
          alert_type: string
          condition?: Json
          created_at?: string
          created_by?: string | null
          id?: string
          last_triggered_at?: string | null
          link_id: string
          metric: string
          notify_channels?: Json
          site_id: string
        }
        Update: {
          active?: boolean
          alert_type?: string
          condition?: Json
          created_at?: string
          created_by?: string | null
          id?: string
          last_triggered_at?: string | null
          link_id?: string
          metric?: string
          notify_channels?: Json
          site_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_link_alerts_link"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "link_summary_v2"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_link_alerts_link"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "tracked_links"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "link_alerts_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      link_annotations: {
        Row: {
          annotated_at: string
          color: string | null
          created_at: string
          created_by: string | null
          icon: string | null
          id: string
          label: string
          link_id: string
          site_id: string
        }
        Insert: {
          annotated_at?: string
          color?: string | null
          created_at?: string
          created_by?: string | null
          icon?: string | null
          id?: string
          label: string
          link_id: string
          site_id: string
        }
        Update: {
          annotated_at?: string
          color?: string | null
          created_at?: string
          created_by?: string | null
          icon?: string | null
          id?: string
          label?: string
          link_id?: string
          site_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_link_annotations_link"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "link_summary_v2"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_link_annotations_link"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "tracked_links"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "link_annotations_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      link_clicks: {
        Row: {
          ad_click_ids: Json | null
          browser: string | null
          city: string | null
          clicked_at: string
          conversion_id: string | null
          conversion_type: string | null
          conversion_value: number | null
          converted_at: string | null
          country: string | null
          device_type: string | null
          id: string
          ip: string | null
          is_bot: boolean
          is_returning: boolean
          is_unique: boolean
          language: string | null
          link_id: string
          os: string | null
          referrer_domain: string | null
          referrer_source: string | null
          referrer_url: string | null
          region: string | null
          site_id: string
          user_agent: string | null
          utm_campaign: string | null
          utm_content: string | null
          utm_id: string | null
          utm_medium: string | null
          utm_source: string | null
          utm_term: string | null
          visitor_id: string | null
        }
        Insert: {
          ad_click_ids?: Json | null
          browser?: string | null
          city?: string | null
          clicked_at?: string
          conversion_id?: string | null
          conversion_type?: string | null
          conversion_value?: number | null
          converted_at?: string | null
          country?: string | null
          device_type?: string | null
          id?: string
          ip?: string | null
          is_bot?: boolean
          is_returning?: boolean
          is_unique?: boolean
          language?: string | null
          link_id: string
          os?: string | null
          referrer_domain?: string | null
          referrer_source?: string | null
          referrer_url?: string | null
          region?: string | null
          site_id: string
          user_agent?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_id?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
          visitor_id?: string | null
        }
        Update: {
          ad_click_ids?: Json | null
          browser?: string | null
          city?: string | null
          clicked_at?: string
          conversion_id?: string | null
          conversion_type?: string | null
          conversion_value?: number | null
          converted_at?: string | null
          country?: string | null
          device_type?: string | null
          id?: string
          ip?: string | null
          is_bot?: boolean
          is_returning?: boolean
          is_unique?: boolean
          language?: string | null
          link_id?: string
          os?: string | null
          referrer_domain?: string | null
          referrer_source?: string | null
          referrer_url?: string | null
          region?: string | null
          site_id?: string
          user_agent?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_id?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
          visitor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "link_clicks_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      link_clicks_2026_05: {
        Row: {
          ad_click_ids: Json | null
          browser: string | null
          city: string | null
          clicked_at: string
          conversion_id: string | null
          conversion_type: string | null
          conversion_value: number | null
          converted_at: string | null
          country: string | null
          device_type: string | null
          id: string
          ip: string | null
          is_bot: boolean
          is_returning: boolean
          is_unique: boolean
          language: string | null
          link_id: string
          os: string | null
          referrer_domain: string | null
          referrer_source: string | null
          referrer_url: string | null
          region: string | null
          site_id: string
          user_agent: string | null
          utm_campaign: string | null
          utm_content: string | null
          utm_id: string | null
          utm_medium: string | null
          utm_source: string | null
          utm_term: string | null
          visitor_id: string | null
        }
        Insert: {
          ad_click_ids?: Json | null
          browser?: string | null
          city?: string | null
          clicked_at?: string
          conversion_id?: string | null
          conversion_type?: string | null
          conversion_value?: number | null
          converted_at?: string | null
          country?: string | null
          device_type?: string | null
          id?: string
          ip?: string | null
          is_bot?: boolean
          is_returning?: boolean
          is_unique?: boolean
          language?: string | null
          link_id: string
          os?: string | null
          referrer_domain?: string | null
          referrer_source?: string | null
          referrer_url?: string | null
          region?: string | null
          site_id: string
          user_agent?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_id?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
          visitor_id?: string | null
        }
        Update: {
          ad_click_ids?: Json | null
          browser?: string | null
          city?: string | null
          clicked_at?: string
          conversion_id?: string | null
          conversion_type?: string | null
          conversion_value?: number | null
          converted_at?: string | null
          country?: string | null
          device_type?: string | null
          id?: string
          ip?: string | null
          is_bot?: boolean
          is_returning?: boolean
          is_unique?: boolean
          language?: string | null
          link_id?: string
          os?: string | null
          referrer_domain?: string | null
          referrer_source?: string | null
          referrer_url?: string | null
          region?: string | null
          site_id?: string
          user_agent?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_id?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
          visitor_id?: string | null
        }
        Relationships: []
      }
      link_clicks_2026_06: {
        Row: {
          ad_click_ids: Json | null
          browser: string | null
          city: string | null
          clicked_at: string
          conversion_id: string | null
          conversion_type: string | null
          conversion_value: number | null
          converted_at: string | null
          country: string | null
          device_type: string | null
          id: string
          ip: string | null
          is_bot: boolean
          is_returning: boolean
          is_unique: boolean
          language: string | null
          link_id: string
          os: string | null
          referrer_domain: string | null
          referrer_source: string | null
          referrer_url: string | null
          region: string | null
          site_id: string
          user_agent: string | null
          utm_campaign: string | null
          utm_content: string | null
          utm_id: string | null
          utm_medium: string | null
          utm_source: string | null
          utm_term: string | null
          visitor_id: string | null
        }
        Insert: {
          ad_click_ids?: Json | null
          browser?: string | null
          city?: string | null
          clicked_at?: string
          conversion_id?: string | null
          conversion_type?: string | null
          conversion_value?: number | null
          converted_at?: string | null
          country?: string | null
          device_type?: string | null
          id?: string
          ip?: string | null
          is_bot?: boolean
          is_returning?: boolean
          is_unique?: boolean
          language?: string | null
          link_id: string
          os?: string | null
          referrer_domain?: string | null
          referrer_source?: string | null
          referrer_url?: string | null
          region?: string | null
          site_id: string
          user_agent?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_id?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
          visitor_id?: string | null
        }
        Update: {
          ad_click_ids?: Json | null
          browser?: string | null
          city?: string | null
          clicked_at?: string
          conversion_id?: string | null
          conversion_type?: string | null
          conversion_value?: number | null
          converted_at?: string | null
          country?: string | null
          device_type?: string | null
          id?: string
          ip?: string | null
          is_bot?: boolean
          is_returning?: boolean
          is_unique?: boolean
          language?: string | null
          link_id?: string
          os?: string | null
          referrer_domain?: string | null
          referrer_source?: string | null
          referrer_url?: string | null
          region?: string | null
          site_id?: string
          user_agent?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_id?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
          visitor_id?: string | null
        }
        Relationships: []
      }
      link_clicks_2026_07: {
        Row: {
          ad_click_ids: Json | null
          browser: string | null
          city: string | null
          clicked_at: string
          conversion_id: string | null
          conversion_type: string | null
          conversion_value: number | null
          converted_at: string | null
          country: string | null
          device_type: string | null
          id: string
          ip: string | null
          is_bot: boolean
          is_returning: boolean
          is_unique: boolean
          language: string | null
          link_id: string
          os: string | null
          referrer_domain: string | null
          referrer_source: string | null
          referrer_url: string | null
          region: string | null
          site_id: string
          user_agent: string | null
          utm_campaign: string | null
          utm_content: string | null
          utm_id: string | null
          utm_medium: string | null
          utm_source: string | null
          utm_term: string | null
          visitor_id: string | null
        }
        Insert: {
          ad_click_ids?: Json | null
          browser?: string | null
          city?: string | null
          clicked_at?: string
          conversion_id?: string | null
          conversion_type?: string | null
          conversion_value?: number | null
          converted_at?: string | null
          country?: string | null
          device_type?: string | null
          id?: string
          ip?: string | null
          is_bot?: boolean
          is_returning?: boolean
          is_unique?: boolean
          language?: string | null
          link_id: string
          os?: string | null
          referrer_domain?: string | null
          referrer_source?: string | null
          referrer_url?: string | null
          region?: string | null
          site_id: string
          user_agent?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_id?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
          visitor_id?: string | null
        }
        Update: {
          ad_click_ids?: Json | null
          browser?: string | null
          city?: string | null
          clicked_at?: string
          conversion_id?: string | null
          conversion_type?: string | null
          conversion_value?: number | null
          converted_at?: string | null
          country?: string | null
          device_type?: string | null
          id?: string
          ip?: string | null
          is_bot?: boolean
          is_returning?: boolean
          is_unique?: boolean
          language?: string | null
          link_id?: string
          os?: string | null
          referrer_domain?: string | null
          referrer_source?: string | null
          referrer_url?: string | null
          region?: string | null
          site_id?: string
          user_agent?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_id?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
          visitor_id?: string | null
        }
        Relationships: []
      }
      link_clicks_2026_08: {
        Row: {
          ad_click_ids: Json | null
          browser: string | null
          city: string | null
          clicked_at: string
          conversion_id: string | null
          conversion_type: string | null
          conversion_value: number | null
          converted_at: string | null
          country: string | null
          device_type: string | null
          id: string
          ip: string | null
          is_bot: boolean
          is_returning: boolean
          is_unique: boolean
          language: string | null
          link_id: string
          os: string | null
          referrer_domain: string | null
          referrer_source: string | null
          referrer_url: string | null
          region: string | null
          site_id: string
          user_agent: string | null
          utm_campaign: string | null
          utm_content: string | null
          utm_id: string | null
          utm_medium: string | null
          utm_source: string | null
          utm_term: string | null
          visitor_id: string | null
        }
        Insert: {
          ad_click_ids?: Json | null
          browser?: string | null
          city?: string | null
          clicked_at?: string
          conversion_id?: string | null
          conversion_type?: string | null
          conversion_value?: number | null
          converted_at?: string | null
          country?: string | null
          device_type?: string | null
          id?: string
          ip?: string | null
          is_bot?: boolean
          is_returning?: boolean
          is_unique?: boolean
          language?: string | null
          link_id: string
          os?: string | null
          referrer_domain?: string | null
          referrer_source?: string | null
          referrer_url?: string | null
          region?: string | null
          site_id: string
          user_agent?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_id?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
          visitor_id?: string | null
        }
        Update: {
          ad_click_ids?: Json | null
          browser?: string | null
          city?: string | null
          clicked_at?: string
          conversion_id?: string | null
          conversion_type?: string | null
          conversion_value?: number | null
          converted_at?: string | null
          country?: string | null
          device_type?: string | null
          id?: string
          ip?: string | null
          is_bot?: boolean
          is_returning?: boolean
          is_unique?: boolean
          language?: string | null
          link_id?: string
          os?: string | null
          referrer_domain?: string | null
          referrer_source?: string | null
          referrer_url?: string | null
          region?: string | null
          site_id?: string
          user_agent?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_id?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
          visitor_id?: string | null
        }
        Relationships: []
      }
      link_clicks_2026_09: {
        Row: {
          ad_click_ids: Json | null
          browser: string | null
          city: string | null
          clicked_at: string
          conversion_id: string | null
          conversion_type: string | null
          conversion_value: number | null
          converted_at: string | null
          country: string | null
          device_type: string | null
          id: string
          ip: string | null
          is_bot: boolean
          is_returning: boolean
          is_unique: boolean
          language: string | null
          link_id: string
          os: string | null
          referrer_domain: string | null
          referrer_source: string | null
          referrer_url: string | null
          region: string | null
          site_id: string
          user_agent: string | null
          utm_campaign: string | null
          utm_content: string | null
          utm_id: string | null
          utm_medium: string | null
          utm_source: string | null
          utm_term: string | null
          visitor_id: string | null
        }
        Insert: {
          ad_click_ids?: Json | null
          browser?: string | null
          city?: string | null
          clicked_at?: string
          conversion_id?: string | null
          conversion_type?: string | null
          conversion_value?: number | null
          converted_at?: string | null
          country?: string | null
          device_type?: string | null
          id?: string
          ip?: string | null
          is_bot?: boolean
          is_returning?: boolean
          is_unique?: boolean
          language?: string | null
          link_id: string
          os?: string | null
          referrer_domain?: string | null
          referrer_source?: string | null
          referrer_url?: string | null
          region?: string | null
          site_id: string
          user_agent?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_id?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
          visitor_id?: string | null
        }
        Update: {
          ad_click_ids?: Json | null
          browser?: string | null
          city?: string | null
          clicked_at?: string
          conversion_id?: string | null
          conversion_type?: string | null
          conversion_value?: number | null
          converted_at?: string | null
          country?: string | null
          device_type?: string | null
          id?: string
          ip?: string | null
          is_bot?: boolean
          is_returning?: boolean
          is_unique?: boolean
          language?: string | null
          link_id?: string
          os?: string | null
          referrer_domain?: string | null
          referrer_source?: string | null
          referrer_url?: string | null
          region?: string | null
          site_id?: string
          user_agent?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_id?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
          visitor_id?: string | null
        }
        Relationships: []
      }
      link_clicks_2026_10: {
        Row: {
          ad_click_ids: Json | null
          browser: string | null
          city: string | null
          clicked_at: string
          conversion_id: string | null
          conversion_type: string | null
          conversion_value: number | null
          converted_at: string | null
          country: string | null
          device_type: string | null
          id: string
          ip: string | null
          is_bot: boolean
          is_returning: boolean
          is_unique: boolean
          language: string | null
          link_id: string
          os: string | null
          referrer_domain: string | null
          referrer_source: string | null
          referrer_url: string | null
          region: string | null
          site_id: string
          user_agent: string | null
          utm_campaign: string | null
          utm_content: string | null
          utm_id: string | null
          utm_medium: string | null
          utm_source: string | null
          utm_term: string | null
          visitor_id: string | null
        }
        Insert: {
          ad_click_ids?: Json | null
          browser?: string | null
          city?: string | null
          clicked_at?: string
          conversion_id?: string | null
          conversion_type?: string | null
          conversion_value?: number | null
          converted_at?: string | null
          country?: string | null
          device_type?: string | null
          id?: string
          ip?: string | null
          is_bot?: boolean
          is_returning?: boolean
          is_unique?: boolean
          language?: string | null
          link_id: string
          os?: string | null
          referrer_domain?: string | null
          referrer_source?: string | null
          referrer_url?: string | null
          region?: string | null
          site_id: string
          user_agent?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_id?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
          visitor_id?: string | null
        }
        Update: {
          ad_click_ids?: Json | null
          browser?: string | null
          city?: string | null
          clicked_at?: string
          conversion_id?: string | null
          conversion_type?: string | null
          conversion_value?: number | null
          converted_at?: string | null
          country?: string | null
          device_type?: string | null
          id?: string
          ip?: string | null
          is_bot?: boolean
          is_returning?: boolean
          is_unique?: boolean
          language?: string | null
          link_id?: string
          os?: string | null
          referrer_domain?: string | null
          referrer_source?: string | null
          referrer_url?: string | null
          region?: string | null
          site_id?: string
          user_agent?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_id?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
          visitor_id?: string | null
        }
        Relationships: []
      }
      link_clicks_2026_11: {
        Row: {
          ad_click_ids: Json | null
          browser: string | null
          city: string | null
          clicked_at: string
          conversion_id: string | null
          conversion_type: string | null
          conversion_value: number | null
          converted_at: string | null
          country: string | null
          device_type: string | null
          id: string
          ip: string | null
          is_bot: boolean
          is_returning: boolean
          is_unique: boolean
          language: string | null
          link_id: string
          os: string | null
          referrer_domain: string | null
          referrer_source: string | null
          referrer_url: string | null
          region: string | null
          site_id: string
          user_agent: string | null
          utm_campaign: string | null
          utm_content: string | null
          utm_id: string | null
          utm_medium: string | null
          utm_source: string | null
          utm_term: string | null
          visitor_id: string | null
        }
        Insert: {
          ad_click_ids?: Json | null
          browser?: string | null
          city?: string | null
          clicked_at?: string
          conversion_id?: string | null
          conversion_type?: string | null
          conversion_value?: number | null
          converted_at?: string | null
          country?: string | null
          device_type?: string | null
          id?: string
          ip?: string | null
          is_bot?: boolean
          is_returning?: boolean
          is_unique?: boolean
          language?: string | null
          link_id: string
          os?: string | null
          referrer_domain?: string | null
          referrer_source?: string | null
          referrer_url?: string | null
          region?: string | null
          site_id: string
          user_agent?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_id?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
          visitor_id?: string | null
        }
        Update: {
          ad_click_ids?: Json | null
          browser?: string | null
          city?: string | null
          clicked_at?: string
          conversion_id?: string | null
          conversion_type?: string | null
          conversion_value?: number | null
          converted_at?: string | null
          country?: string | null
          device_type?: string | null
          id?: string
          ip?: string | null
          is_bot?: boolean
          is_returning?: boolean
          is_unique?: boolean
          language?: string | null
          link_id?: string
          os?: string | null
          referrer_domain?: string | null
          referrer_source?: string | null
          referrer_url?: string | null
          region?: string | null
          site_id?: string
          user_agent?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_id?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
          visitor_id?: string | null
        }
        Relationships: []
      }
      link_clicks_2026_12: {
        Row: {
          ad_click_ids: Json | null
          browser: string | null
          city: string | null
          clicked_at: string
          conversion_id: string | null
          conversion_type: string | null
          conversion_value: number | null
          converted_at: string | null
          country: string | null
          device_type: string | null
          id: string
          ip: string | null
          is_bot: boolean
          is_returning: boolean
          is_unique: boolean
          language: string | null
          link_id: string
          os: string | null
          referrer_domain: string | null
          referrer_source: string | null
          referrer_url: string | null
          region: string | null
          site_id: string
          user_agent: string | null
          utm_campaign: string | null
          utm_content: string | null
          utm_id: string | null
          utm_medium: string | null
          utm_source: string | null
          utm_term: string | null
          visitor_id: string | null
        }
        Insert: {
          ad_click_ids?: Json | null
          browser?: string | null
          city?: string | null
          clicked_at?: string
          conversion_id?: string | null
          conversion_type?: string | null
          conversion_value?: number | null
          converted_at?: string | null
          country?: string | null
          device_type?: string | null
          id?: string
          ip?: string | null
          is_bot?: boolean
          is_returning?: boolean
          is_unique?: boolean
          language?: string | null
          link_id: string
          os?: string | null
          referrer_domain?: string | null
          referrer_source?: string | null
          referrer_url?: string | null
          region?: string | null
          site_id: string
          user_agent?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_id?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
          visitor_id?: string | null
        }
        Update: {
          ad_click_ids?: Json | null
          browser?: string | null
          city?: string | null
          clicked_at?: string
          conversion_id?: string | null
          conversion_type?: string | null
          conversion_value?: number | null
          converted_at?: string | null
          country?: string | null
          device_type?: string | null
          id?: string
          ip?: string | null
          is_bot?: boolean
          is_returning?: boolean
          is_unique?: boolean
          language?: string | null
          link_id?: string
          os?: string | null
          referrer_domain?: string | null
          referrer_source?: string | null
          referrer_url?: string | null
          region?: string | null
          site_id?: string
          user_agent?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_id?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
          visitor_id?: string | null
        }
        Relationships: []
      }
      link_clicks_default: {
        Row: {
          ad_click_ids: Json | null
          browser: string | null
          city: string | null
          clicked_at: string
          conversion_id: string | null
          conversion_type: string | null
          conversion_value: number | null
          converted_at: string | null
          country: string | null
          device_type: string | null
          id: string
          ip: string | null
          is_bot: boolean
          is_returning: boolean
          is_unique: boolean
          language: string | null
          link_id: string
          os: string | null
          referrer_domain: string | null
          referrer_source: string | null
          referrer_url: string | null
          region: string | null
          site_id: string
          user_agent: string | null
          utm_campaign: string | null
          utm_content: string | null
          utm_id: string | null
          utm_medium: string | null
          utm_source: string | null
          utm_term: string | null
          visitor_id: string | null
        }
        Insert: {
          ad_click_ids?: Json | null
          browser?: string | null
          city?: string | null
          clicked_at?: string
          conversion_id?: string | null
          conversion_type?: string | null
          conversion_value?: number | null
          converted_at?: string | null
          country?: string | null
          device_type?: string | null
          id?: string
          ip?: string | null
          is_bot?: boolean
          is_returning?: boolean
          is_unique?: boolean
          language?: string | null
          link_id: string
          os?: string | null
          referrer_domain?: string | null
          referrer_source?: string | null
          referrer_url?: string | null
          region?: string | null
          site_id: string
          user_agent?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_id?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
          visitor_id?: string | null
        }
        Update: {
          ad_click_ids?: Json | null
          browser?: string | null
          city?: string | null
          clicked_at?: string
          conversion_id?: string | null
          conversion_type?: string | null
          conversion_value?: number | null
          converted_at?: string | null
          country?: string | null
          device_type?: string | null
          id?: string
          ip?: string | null
          is_bot?: boolean
          is_returning?: boolean
          is_unique?: boolean
          language?: string | null
          link_id?: string
          os?: string | null
          referrer_domain?: string | null
          referrer_source?: string | null
          referrer_url?: string | null
          region?: string | null
          site_id?: string
          user_agent?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_id?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
          visitor_id?: string | null
        }
        Relationships: []
      }
      link_daily_metrics: {
        Row: {
          bot_clicks: number
          cities: Json
          clicks: number
          conversion_value: number
          conversions: number
          countries: Json
          date: string
          desktop_clicks: number
          hourly_clicks: Json
          id: string
          link_id: string
          mobile_clicks: number
          ref_direct: number
          ref_email: number
          ref_other: number
          ref_referral: number
          ref_search: number
          ref_social: number
          site_id: string
          tablet_clicks: number
          unique_visitors: number
          weekday: number
        }
        Insert: {
          bot_clicks?: number
          cities?: Json
          clicks?: number
          conversion_value?: number
          conversions?: number
          countries?: Json
          date: string
          desktop_clicks?: number
          hourly_clicks?: Json
          id?: string
          link_id: string
          mobile_clicks?: number
          ref_direct?: number
          ref_email?: number
          ref_other?: number
          ref_referral?: number
          ref_search?: number
          ref_social?: number
          site_id: string
          tablet_clicks?: number
          unique_visitors?: number
          weekday: number
        }
        Update: {
          bot_clicks?: number
          cities?: Json
          clicks?: number
          conversion_value?: number
          conversions?: number
          countries?: Json
          date?: string
          desktop_clicks?: number
          hourly_clicks?: Json
          id?: string
          link_id?: string
          mobile_clicks?: number
          ref_direct?: number
          ref_email?: number
          ref_other?: number
          ref_referral?: number
          ref_search?: number
          ref_social?: number
          site_id?: string
          tablet_clicks?: number
          unique_visitors?: number
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "fk_link_daily_metrics_link"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "link_summary_v2"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_link_daily_metrics_link"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "tracked_links"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "link_daily_metrics_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      link_goals: {
        Row: {
          created_at: string
          created_by: string | null
          deadline: string | null
          id: string
          link_id: string
          metric: string
          notify_channels: Json
          reached_at: string | null
          site_id: string
          target_value: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          deadline?: string | null
          id?: string
          link_id: string
          metric: string
          notify_channels?: Json
          reached_at?: string | null
          site_id: string
          target_value: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          deadline?: string | null
          id?: string
          link_id?: string
          metric?: string
          notify_channels?: Json
          reached_at?: string | null
          site_id?: string
          target_value?: number
        }
        Relationships: [
          {
            foreignKeyName: "fk_link_goals_link"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "link_summary_v2"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_link_goals_link"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "tracked_links"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "link_goals_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      link_in_bio_entries: {
        Row: {
          created_at: string | null
          id: string
          link_id: string
          position: number
          post_id: string
          site_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          link_id: string
          position: number
          post_id: string
          site_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          link_id?: string
          position?: number
          post_id?: string
          site_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "link_in_bio_entries_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "link_summary_v2"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "link_in_bio_entries_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "tracked_links"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "link_in_bio_entries_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "social_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "link_in_bio_entries_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      link_qr_cards: {
        Row: {
          composition: Json | null
          config: Json
          created_at: string
          id: string
          link_id: string
          name: string
          preview_url: string | null
          site_id: string
          sort_order: number
          storage_path: string | null
          updated_at: string
        }
        Insert: {
          composition?: Json | null
          config?: Json
          created_at?: string
          id?: string
          link_id: string
          name?: string
          preview_url?: string | null
          site_id: string
          sort_order?: number
          storage_path?: string | null
          updated_at?: string
        }
        Update: {
          composition?: Json | null
          config?: Json
          created_at?: string
          id?: string
          link_id?: string
          name?: string
          preview_url?: string | null
          site_id?: string
          sort_order?: number
          storage_path?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "link_qr_cards_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "link_summary_v2"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "link_qr_cards_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "tracked_links"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "link_qr_cards_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      link_qr_templates: {
        Row: {
          composition: Json | null
          config: Json
          created_at: string
          id: string
          name: string
          site_id: string
          sort_order: number
          thumbnail_path: string | null
          thumbnail_url: string | null
        }
        Insert: {
          composition?: Json | null
          config?: Json
          created_at?: string
          id?: string
          name: string
          site_id: string
          sort_order?: number
          thumbnail_path?: string | null
          thumbnail_url?: string | null
        }
        Update: {
          composition?: Json | null
          config?: Json
          created_at?: string
          id?: string
          name?: string
          site_id?: string
          sort_order?: number
          thumbnail_path?: string | null
          thumbnail_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "link_qr_templates_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      link_settings: {
        Row: {
          auto_qr: boolean
          bot_filtering: boolean
          config: Json
          created_at: string
          default_code_length: number
          default_redirect_type: number
          id: string
          site_id: string
          updated_at: string
        }
        Insert: {
          auto_qr?: boolean
          bot_filtering?: boolean
          config?: Json
          created_at?: string
          default_code_length?: number
          default_redirect_type?: number
          id?: string
          site_id: string
          updated_at?: string
        }
        Update: {
          auto_qr?: boolean
          bot_filtering?: boolean
          config?: Json
          created_at?: string
          default_code_length?: number
          default_redirect_type?: number
          id?: string
          site_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "link_settings_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: true
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      link_utm_presets: {
        Row: {
          created_at: string
          id: string
          name: string
          site_id: string
          sort_order: number
          utm_campaign: string | null
          utm_content: string | null
          utm_id: string | null
          utm_medium: string | null
          utm_source: string | null
          utm_term: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          site_id: string
          sort_order?: number
          utm_campaign?: string | null
          utm_content?: string | null
          utm_id?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          site_id?: string
          sort_order?: number
          utm_campaign?: string | null
          utm_content?: string | null
          utm_id?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "link_utm_presets_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      linktree_block_metrics: {
        Row: {
          block_id: string
          clicks: number
          created_at: string
          date: string
          id: string
          site_id: string
          unique_visitors: number
        }
        Insert: {
          block_id: string
          clicks?: number
          created_at?: string
          date: string
          id?: string
          site_id: string
          unique_visitors?: number
        }
        Update: {
          block_id?: string
          clicks?: number
          created_at?: string
          date?: string
          id?: string
          site_id?: string
          unique_visitors?: number
        }
        Relationships: [
          {
            foreignKeyName: "linktree_block_metrics_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      linktree_daily_metrics: {
        Row: {
          bot_views: number
          countries: Json
          date: string
          desktop_views: number
          hourly_views: Json
          id: string
          link_clicks: number
          link_clicks_by_key: Json
          mobile_views: number
          pageviews: number
          ref_direct: number
          ref_email: number
          ref_other: number
          ref_referral: number
          ref_search: number
          ref_social: number
          site_id: string
          tablet_views: number
          unique_visitors: number
          weekday: number
        }
        Insert: {
          bot_views?: number
          countries?: Json
          date: string
          desktop_views?: number
          hourly_views?: Json
          id?: string
          link_clicks?: number
          link_clicks_by_key?: Json
          mobile_views?: number
          pageviews?: number
          ref_direct?: number
          ref_email?: number
          ref_other?: number
          ref_referral?: number
          ref_search?: number
          ref_social?: number
          site_id: string
          tablet_views?: number
          unique_visitors?: number
          weekday: number
        }
        Update: {
          bot_views?: number
          countries?: Json
          date?: string
          desktop_views?: number
          hourly_views?: Json
          id?: string
          link_clicks?: number
          link_clicks_by_key?: Json
          mobile_views?: number
          pageviews?: number
          ref_direct?: number
          ref_email?: number
          ref_other?: number
          ref_referral?: number
          ref_search?: number
          ref_social?: number
          site_id?: string
          tablet_views?: number
          unique_visitors?: number
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "linktree_daily_metrics_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      linktree_events: {
        Row: {
          browser: string | null
          city: string | null
          country: string | null
          created_at: string
          device_type: string | null
          event_type: string
          id: string
          ip: string | null
          is_bot: boolean
          is_unique: boolean
          language: string | null
          link_key: string | null
          os: string | null
          referrer_domain: string | null
          referrer_source: string | null
          referrer_url: string | null
          region: string | null
          site_id: string
          user_agent: string | null
          visitor_id: string | null
        }
        Insert: {
          browser?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          device_type?: string | null
          event_type: string
          id?: string
          ip?: string | null
          is_bot?: boolean
          is_unique?: boolean
          language?: string | null
          link_key?: string | null
          os?: string | null
          referrer_domain?: string | null
          referrer_source?: string | null
          referrer_url?: string | null
          region?: string | null
          site_id: string
          user_agent?: string | null
          visitor_id?: string | null
        }
        Update: {
          browser?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          device_type?: string | null
          event_type?: string
          id?: string
          ip?: string | null
          is_bot?: boolean
          is_unique?: boolean
          language?: string | null
          link_key?: string | null
          os?: string | null
          referrer_domain?: string | null
          referrer_source?: string | null
          referrer_url?: string | null
          region?: string | null
          site_id?: string
          user_agent?: string | null
          visitor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "linktree_events_site_fk"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      linktree_events_2026_05: {
        Row: {
          browser: string | null
          city: string | null
          country: string | null
          created_at: string
          device_type: string | null
          event_type: string
          id: string
          ip: string | null
          is_bot: boolean
          is_unique: boolean
          language: string | null
          link_key: string | null
          os: string | null
          referrer_domain: string | null
          referrer_source: string | null
          referrer_url: string | null
          region: string | null
          site_id: string
          user_agent: string | null
          visitor_id: string | null
        }
        Insert: {
          browser?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          device_type?: string | null
          event_type: string
          id?: string
          ip?: string | null
          is_bot?: boolean
          is_unique?: boolean
          language?: string | null
          link_key?: string | null
          os?: string | null
          referrer_domain?: string | null
          referrer_source?: string | null
          referrer_url?: string | null
          region?: string | null
          site_id: string
          user_agent?: string | null
          visitor_id?: string | null
        }
        Update: {
          browser?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          device_type?: string | null
          event_type?: string
          id?: string
          ip?: string | null
          is_bot?: boolean
          is_unique?: boolean
          language?: string | null
          link_key?: string | null
          os?: string | null
          referrer_domain?: string | null
          referrer_source?: string | null
          referrer_url?: string | null
          region?: string | null
          site_id?: string
          user_agent?: string | null
          visitor_id?: string | null
        }
        Relationships: []
      }
      linktree_events_2026_06: {
        Row: {
          browser: string | null
          city: string | null
          country: string | null
          created_at: string
          device_type: string | null
          event_type: string
          id: string
          ip: string | null
          is_bot: boolean
          is_unique: boolean
          language: string | null
          link_key: string | null
          os: string | null
          referrer_domain: string | null
          referrer_source: string | null
          referrer_url: string | null
          region: string | null
          site_id: string
          user_agent: string | null
          visitor_id: string | null
        }
        Insert: {
          browser?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          device_type?: string | null
          event_type: string
          id?: string
          ip?: string | null
          is_bot?: boolean
          is_unique?: boolean
          language?: string | null
          link_key?: string | null
          os?: string | null
          referrer_domain?: string | null
          referrer_source?: string | null
          referrer_url?: string | null
          region?: string | null
          site_id: string
          user_agent?: string | null
          visitor_id?: string | null
        }
        Update: {
          browser?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          device_type?: string | null
          event_type?: string
          id?: string
          ip?: string | null
          is_bot?: boolean
          is_unique?: boolean
          language?: string | null
          link_key?: string | null
          os?: string | null
          referrer_domain?: string | null
          referrer_source?: string | null
          referrer_url?: string | null
          region?: string | null
          site_id?: string
          user_agent?: string | null
          visitor_id?: string | null
        }
        Relationships: []
      }
      linktree_events_2026_07: {
        Row: {
          browser: string | null
          city: string | null
          country: string | null
          created_at: string
          device_type: string | null
          event_type: string
          id: string
          ip: string | null
          is_bot: boolean
          is_unique: boolean
          language: string | null
          link_key: string | null
          os: string | null
          referrer_domain: string | null
          referrer_source: string | null
          referrer_url: string | null
          region: string | null
          site_id: string
          user_agent: string | null
          visitor_id: string | null
        }
        Insert: {
          browser?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          device_type?: string | null
          event_type: string
          id?: string
          ip?: string | null
          is_bot?: boolean
          is_unique?: boolean
          language?: string | null
          link_key?: string | null
          os?: string | null
          referrer_domain?: string | null
          referrer_source?: string | null
          referrer_url?: string | null
          region?: string | null
          site_id: string
          user_agent?: string | null
          visitor_id?: string | null
        }
        Update: {
          browser?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          device_type?: string | null
          event_type?: string
          id?: string
          ip?: string | null
          is_bot?: boolean
          is_unique?: boolean
          language?: string | null
          link_key?: string | null
          os?: string | null
          referrer_domain?: string | null
          referrer_source?: string | null
          referrer_url?: string | null
          region?: string | null
          site_id?: string
          user_agent?: string | null
          visitor_id?: string | null
        }
        Relationships: []
      }
      linktree_events_default: {
        Row: {
          browser: string | null
          city: string | null
          country: string | null
          created_at: string
          device_type: string | null
          event_type: string
          id: string
          ip: string | null
          is_bot: boolean
          is_unique: boolean
          language: string | null
          link_key: string | null
          os: string | null
          referrer_domain: string | null
          referrer_source: string | null
          referrer_url: string | null
          region: string | null
          site_id: string
          user_agent: string | null
          visitor_id: string | null
        }
        Insert: {
          browser?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          device_type?: string | null
          event_type: string
          id?: string
          ip?: string | null
          is_bot?: boolean
          is_unique?: boolean
          language?: string | null
          link_key?: string | null
          os?: string | null
          referrer_domain?: string | null
          referrer_source?: string | null
          referrer_url?: string | null
          region?: string | null
          site_id: string
          user_agent?: string | null
          visitor_id?: string | null
        }
        Update: {
          browser?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          device_type?: string | null
          event_type?: string
          id?: string
          ip?: string | null
          is_bot?: boolean
          is_unique?: boolean
          language?: string | null
          link_key?: string | null
          os?: string | null
          referrer_domain?: string | null
          referrer_source?: string | null
          referrer_url?: string | null
          region?: string | null
          site_id?: string
          user_agent?: string | null
          visitor_id?: string | null
        }
        Relationships: []
      }
      lugar_aliases: {
        Row: {
          alias_norm: string
          ambiguo: boolean
          semente_versao: number
          slug: string
        }
        Insert: {
          alias_norm: string
          ambiguo?: boolean
          semente_versao: number
          slug: string
        }
        Update: {
          alias_norm?: string
          ambiguo?: boolean
          semente_versao?: number
          slug?: string
        }
        Relationships: [
          {
            foreignKeyName: "lugar_aliases_slug_fkey"
            columns: ["slug"]
            isOneToOne: false
            referencedRelation: "lugares"
            referencedColumns: ["slug"]
          },
        ]
      }
      lugares: {
        Row: {
          nivel: string
          pais_iso2: string
          slug: string
        }
        Insert: {
          nivel: string
          pais_iso2: string
          slug: string
        }
        Update: {
          nivel?: string
          pais_iso2?: string
          slug?: string
        }
        Relationships: []
      }
      media_asset_usage: {
        Row: {
          asset_id: string
          created_at: string
          field_name: string
          id: string
          resource_id: string
          resource_type: Database["public"]["Enums"]["media_usage_resource"]
        }
        Insert: {
          asset_id: string
          created_at?: string
          field_name: string
          id?: string
          resource_id: string
          resource_type: Database["public"]["Enums"]["media_usage_resource"]
        }
        Update: {
          asset_id?: string
          created_at?: string
          field_name?: string
          id?: string
          resource_id?: string
          resource_type?: Database["public"]["Enums"]["media_usage_resource"]
        }
        Relationships: [
          {
            foreignKeyName: "media_asset_usage_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "media_assets"
            referencedColumns: ["id"]
          },
        ]
      }
      media_assets: {
        Row: {
          alt_text: string | null
          blob_pathname: string
          blob_url: string
          content_hash: string
          created_at: string
          deleted_at: string | null
          file_size: number
          filename: string
          folder: string
          height: number | null
          id: string
          mime_type: string
          site_id: string
          tags: string[] | null
          updated_at: string
          uploaded_by: string | null
          width: number | null
        }
        Insert: {
          alt_text?: string | null
          blob_pathname: string
          blob_url: string
          content_hash: string
          created_at?: string
          deleted_at?: string | null
          file_size: number
          filename: string
          folder?: string
          height?: number | null
          id?: string
          mime_type: string
          site_id: string
          tags?: string[] | null
          updated_at?: string
          uploaded_by?: string | null
          width?: number | null
        }
        Update: {
          alt_text?: string | null
          blob_pathname?: string
          blob_url?: string
          content_hash?: string
          created_at?: string
          deleted_at?: string | null
          file_size?: number
          filename?: string
          folder?: string
          height?: number | null
          id?: string
          mime_type?: string
          site_id?: string
          tags?: string[] | null
          updated_at?: string
          uploaded_by?: string | null
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "media_assets_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      newsletter_editions: {
        Row: {
          ab_parent_id: string | null
          ab_sample_pct: number
          ab_variant: string | null
          ab_wait_hours: number
          ab_winner_decided_at: string | null
          content_html: string | null
          content_json: Json | null
          content_mdx: string | null
          created_at: string
          created_by: string | null
          delivery_alerted: boolean
          edition_kind: string
          error_message: string | null
          id: string
          idea_created_at: string | null
          idea_notes: string | null
          max_retries: number
          newsletter_type_id: string | null
          notes: string | null
          paired_edition_id: string | null
          preheader: string | null
          queue_position: number | null
          retry_count: number
          review_entered_at: string | null
          scheduled_at: string | null
          segment: string
          send_count: number
          sent_at: string | null
          site_id: string
          slot_date: string | null
          social_config: Json | null
          source_blog_post_id: string | null
          stats_bounces: number
          stats_clicks: number
          stats_complaints: number
          stats_delivered: number
          stats_opens: number
          stats_stale: boolean
          stats_unsubs: number
          status: string
          subject: string
          test_sent_at: string | null
          total_subscribers: number
          updated_at: string
          web_archive_enabled: boolean
        }
        Insert: {
          ab_parent_id?: string | null
          ab_sample_pct?: number
          ab_variant?: string | null
          ab_wait_hours?: number
          ab_winner_decided_at?: string | null
          content_html?: string | null
          content_json?: Json | null
          content_mdx?: string | null
          created_at?: string
          created_by?: string | null
          delivery_alerted?: boolean
          edition_kind?: string
          error_message?: string | null
          id?: string
          idea_created_at?: string | null
          idea_notes?: string | null
          max_retries?: number
          newsletter_type_id?: string | null
          notes?: string | null
          paired_edition_id?: string | null
          preheader?: string | null
          queue_position?: number | null
          retry_count?: number
          review_entered_at?: string | null
          scheduled_at?: string | null
          segment?: string
          send_count?: number
          sent_at?: string | null
          site_id: string
          slot_date?: string | null
          social_config?: Json | null
          source_blog_post_id?: string | null
          stats_bounces?: number
          stats_clicks?: number
          stats_complaints?: number
          stats_delivered?: number
          stats_opens?: number
          stats_stale?: boolean
          stats_unsubs?: number
          status?: string
          subject: string
          test_sent_at?: string | null
          total_subscribers?: number
          updated_at?: string
          web_archive_enabled?: boolean
        }
        Update: {
          ab_parent_id?: string | null
          ab_sample_pct?: number
          ab_variant?: string | null
          ab_wait_hours?: number
          ab_winner_decided_at?: string | null
          content_html?: string | null
          content_json?: Json | null
          content_mdx?: string | null
          created_at?: string
          created_by?: string | null
          delivery_alerted?: boolean
          edition_kind?: string
          error_message?: string | null
          id?: string
          idea_created_at?: string | null
          idea_notes?: string | null
          max_retries?: number
          newsletter_type_id?: string | null
          notes?: string | null
          paired_edition_id?: string | null
          preheader?: string | null
          queue_position?: number | null
          retry_count?: number
          review_entered_at?: string | null
          scheduled_at?: string | null
          segment?: string
          send_count?: number
          sent_at?: string | null
          site_id?: string
          slot_date?: string | null
          social_config?: Json | null
          source_blog_post_id?: string | null
          stats_bounces?: number
          stats_clicks?: number
          stats_complaints?: number
          stats_delivered?: number
          stats_opens?: number
          stats_stale?: boolean
          stats_unsubs?: number
          status?: string
          subject?: string
          test_sent_at?: string | null
          total_subscribers?: number
          updated_at?: string
          web_archive_enabled?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "newsletter_editions_ab_parent_id_fkey"
            columns: ["ab_parent_id"]
            isOneToOne: false
            referencedRelation: "newsletter_editions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "newsletter_editions_newsletter_type_id_fkey"
            columns: ["newsletter_type_id"]
            isOneToOne: false
            referencedRelation: "newsletter_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "newsletter_editions_paired_edition_id_fkey"
            columns: ["paired_edition_id"]
            isOneToOne: false
            referencedRelation: "newsletter_editions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "newsletter_editions_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "newsletter_editions_source_blog_post_id_fkey"
            columns: ["source_blog_post_id"]
            isOneToOne: false
            referencedRelation: "blog_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      newsletter_sends: {
        Row: {
          bounce_type: string | null
          clicked_at: string | null
          created_at: string
          delivered_at: string | null
          edition_id: string
          id: string
          last_attempt_at: string | null
          link_id: string | null
          link_rewrite_enabled: boolean
          open_ip: unknown
          open_user_agent: string | null
          opened_at: string | null
          provider_message_id: string | null
          status: string
          subscriber_email: string
        }
        Insert: {
          bounce_type?: string | null
          clicked_at?: string | null
          created_at?: string
          delivered_at?: string | null
          edition_id: string
          id?: string
          last_attempt_at?: string | null
          link_id?: string | null
          link_rewrite_enabled?: boolean
          open_ip?: unknown
          open_user_agent?: string | null
          opened_at?: string | null
          provider_message_id?: string | null
          status?: string
          subscriber_email: string
        }
        Update: {
          bounce_type?: string | null
          clicked_at?: string | null
          created_at?: string
          delivered_at?: string | null
          edition_id?: string
          id?: string
          last_attempt_at?: string | null
          link_id?: string | null
          link_rewrite_enabled?: boolean
          open_ip?: unknown
          open_user_agent?: string | null
          opened_at?: string | null
          provider_message_id?: string | null
          status?: string
          subscriber_email?: string
        }
        Relationships: [
          {
            foreignKeyName: "newsletter_sends_edition_id_fkey"
            columns: ["edition_id"]
            isOneToOne: false
            referencedRelation: "newsletter_editions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "newsletter_sends_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "link_summary_v2"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "newsletter_sends_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "tracked_links"
            referencedColumns: ["id"]
          },
        ]
      }
      newsletter_subscriptions: {
        Row: {
          confirmation_expires_at: string | null
          confirmation_token_hash: string | null
          confirmed_at: string | null
          consent_text_version: string
          email: string
          id: string
          ip: unknown
          locale: string | null
          newsletter_id: string
          referrer: string | null
          site_id: string
          source: string | null
          status: string
          subscribed_at: string
          tracking_consent: boolean
          unsubscribed_at: string | null
          user_agent: string | null
          utm_campaign: string | null
          utm_content: string | null
          utm_medium: string | null
          utm_source: string | null
          utm_term: string | null
          welcome_sent: boolean
        }
        Insert: {
          confirmation_expires_at?: string | null
          confirmation_token_hash?: string | null
          confirmed_at?: string | null
          consent_text_version: string
          email: string
          id?: string
          ip?: unknown
          locale?: string | null
          newsletter_id: string
          referrer?: string | null
          site_id: string
          source?: string | null
          status: string
          subscribed_at?: string
          tracking_consent?: boolean
          unsubscribed_at?: string | null
          user_agent?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
          welcome_sent?: boolean
        }
        Update: {
          confirmation_expires_at?: string | null
          confirmation_token_hash?: string | null
          confirmed_at?: string | null
          consent_text_version?: string
          email?: string
          id?: string
          ip?: unknown
          locale?: string | null
          newsletter_id?: string
          referrer?: string | null
          site_id?: string
          source?: string | null
          status?: string
          subscribed_at?: string
          tracking_consent?: boolean
          unsubscribed_at?: string | null
          user_agent?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
          welcome_sent?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "newsletter_subscriptions_newsletter_id_fkey"
            columns: ["newsletter_id"]
            isOneToOne: false
            referencedRelation: "newsletter_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "newsletter_subscriptions_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      newsletter_types: {
        Row: {
          active: boolean
          author_id: string | null
          badge: string | null
          cadence_days: number
          cadence_label: string | null
          cadence_pattern: Json | null
          cadence_paused: boolean
          cadence_start_date: string | null
          color: string
          color_dark: string | null
          created_at: string
          description: string | null
          id: string
          is_internal: boolean
          landing_content: Json
          last_sent_at: string | null
          linked_tag_id: string | null
          locale: string
          max_bounce_rate_pct: number
          name: string
          og_image_url: string | null
          preferred_send_time: string
          reply_to: string | null
          sender_email: string | null
          sender_name: string | null
          site_id: string
          slug: string
          sort_order: number
          tagline: string | null
          updated_at: string
        }
        Insert: {
          active?: boolean
          author_id?: string | null
          badge?: string | null
          cadence_days?: number
          cadence_label?: string | null
          cadence_pattern?: Json | null
          cadence_paused?: boolean
          cadence_start_date?: string | null
          color?: string
          color_dark?: string | null
          created_at?: string
          description?: string | null
          id: string
          is_internal?: boolean
          landing_content?: Json
          last_sent_at?: string | null
          linked_tag_id?: string | null
          locale: string
          max_bounce_rate_pct?: number
          name: string
          og_image_url?: string | null
          preferred_send_time?: string
          reply_to?: string | null
          sender_email?: string | null
          sender_name?: string | null
          site_id: string
          slug: string
          sort_order?: number
          tagline?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          author_id?: string | null
          badge?: string | null
          cadence_days?: number
          cadence_label?: string | null
          cadence_pattern?: Json | null
          cadence_paused?: boolean
          cadence_start_date?: string | null
          color?: string
          color_dark?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_internal?: boolean
          landing_content?: Json
          last_sent_at?: string | null
          linked_tag_id?: string | null
          locale?: string
          max_bounce_rate_pct?: number
          name?: string
          og_image_url?: string | null
          preferred_send_time?: string
          reply_to?: string | null
          sender_email?: string | null
          sender_name?: string | null
          site_id?: string
          slug?: string
          sort_order?: number
          tagline?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "newsletter_types_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "authors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "newsletter_types_linked_tag_id_fkey"
            columns: ["linked_tag_id"]
            isOneToOne: false
            referencedRelation: "blog_tags"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "newsletter_types_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      niche_outliers_vistos: {
        Row: {
          canal_id: string
          chaves: string[]
          formato: string
          mult_max: number
          n_canal: number
          primeiro_visto_em: string
          published_at: string
          site_id: string
          ultimo_visto_em: string
          video_id: string
          vpd7_max: number
        }
        Insert: {
          canal_id: string
          chaves: string[]
          formato: string
          mult_max: number
          n_canal: number
          primeiro_visto_em: string
          published_at: string
          site_id: string
          ultimo_visto_em: string
          video_id: string
          vpd7_max: number
        }
        Update: {
          canal_id?: string
          chaves?: string[]
          formato?: string
          mult_max?: number
          n_canal?: number
          primeiro_visto_em?: string
          published_at?: string
          site_id?: string
          ultimo_visto_em?: string
          video_id?: string
          vpd7_max?: number
        }
        Relationships: [
          {
            foreignKeyName: "niche_outliers_vistos_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      niche_signal_efeito_bracos: {
        Row: {
          anos_atras: number
          chave: string
          chaves_em_evento: string[]
          criado_em: string
          outlier_video_id: string
          papel: string
          signal_id: string
          site_id: string
          videos: string[]
        }
        Insert: {
          anos_atras?: number
          chave: string
          chaves_em_evento?: string[]
          criado_em?: string
          outlier_video_id: string
          papel: string
          signal_id: string
          site_id: string
          videos: string[]
        }
        Update: {
          anos_atras?: number
          chave?: string
          chaves_em_evento?: string[]
          criado_em?: string
          outlier_video_id?: string
          papel?: string
          signal_id?: string
          site_id?: string
          videos?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "niche_signal_efeito_bracos_signal_id_fkey"
            columns: ["signal_id"]
            isOneToOne: false
            referencedRelation: "niche_signals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "niche_signal_efeito_bracos_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      niche_signal_efeitos: {
        Row: {
          anos_atras: number
          canal_id: string
          dias_sem_cobertura: number | null
          estado: string
          fechado_em: string
          metrica: string
          motivo: string | null
          outlier_published_at: string
          outlier_video_id: string
          papel: string
          pos: number | null
          pre: number | null
          signal_id: string
          site_id: string
          versao_regra: string
          videos_medidos: number | null
        }
        Insert: {
          anos_atras?: number
          canal_id: string
          dias_sem_cobertura?: number | null
          estado: string
          fechado_em?: string
          metrica: string
          motivo?: string | null
          outlier_published_at: string
          outlier_video_id: string
          papel: string
          pos?: number | null
          pre?: number | null
          signal_id: string
          site_id: string
          versao_regra: string
          videos_medidos?: number | null
        }
        Update: {
          anos_atras?: number
          canal_id?: string
          dias_sem_cobertura?: number | null
          estado?: string
          fechado_em?: string
          metrica?: string
          motivo?: string | null
          outlier_published_at?: string
          outlier_video_id?: string
          papel?: string
          pos?: number | null
          pre?: number | null
          signal_id?: string
          site_id?: string
          versao_regra?: string
          videos_medidos?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "niche_signal_efeitos_signal_id_fkey"
            columns: ["signal_id"]
            isOneToOne: false
            referencedRelation: "niche_signals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "niche_signal_efeitos_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      niche_signals: {
        Row: {
          acao: string
          adiado_ate: string | null
          adiado_em: string | null
          adiado_por: string | null
          adiado_vezes: number
          computed_at: string
          dispensa_motivo: string | null
          dispensado_em: string | null
          dispensado_por: string | null
          evidence: Json
          expires_at: string
          first_seen_at: string
          forca: number
          id: string
          kind: string
          motivo: string
          notificacao_falhou_em: string | null
          notificacao_tentativas: number
          notificado_em: string | null
          notificar_como: string
          rule_version: string
          site_id: string
          status: string
          subject_key: string
        }
        Insert: {
          acao: string
          adiado_ate?: string | null
          adiado_em?: string | null
          adiado_por?: string | null
          adiado_vezes?: number
          computed_at: string
          dispensa_motivo?: string | null
          dispensado_em?: string | null
          dispensado_por?: string | null
          evidence: Json
          expires_at: string
          first_seen_at: string
          forca: number
          id?: string
          kind: string
          motivo: string
          notificacao_falhou_em?: string | null
          notificacao_tentativas?: number
          notificado_em?: string | null
          notificar_como?: string
          rule_version: string
          site_id: string
          status?: string
          subject_key: string
        }
        Update: {
          acao?: string
          adiado_ate?: string | null
          adiado_em?: string | null
          adiado_por?: string | null
          adiado_vezes?: number
          computed_at?: string
          dispensa_motivo?: string | null
          dispensado_em?: string | null
          dispensado_por?: string | null
          evidence?: Json
          expires_at?: string
          first_seen_at?: string
          forca?: number
          id?: string
          kind?: string
          motivo?: string
          notificacao_falhou_em?: string | null
          notificacao_tentativas?: number
          notificado_em?: string | null
          notificar_como?: string
          rule_version?: string
          site_id?: string
          status?: string
          subject_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "niche_signals_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      niche_signals_estado: {
        Row: {
          baseline_em: string | null
          computed_at: string
          contagens: Json
          motivo_vazio: string | null
          rule_version: string
          site_id: string
        }
        Insert: {
          baseline_em?: string | null
          computed_at: string
          contagens: Json
          motivo_vazio?: string | null
          rule_version: string
          site_id: string
        }
        Update: {
          baseline_em?: string | null
          computed_at?: string
          contagens?: Json
          motivo_vazio?: string | null
          rule_version?: string
          site_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "niche_signals_estado_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: true
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_deliveries: {
        Row: {
          attempts: number
          channel: string
          created_at: string
          id: string
          last_error: string | null
          next_retry_at: string | null
          notification_id: string
          sent_at: string | null
          status: string
        }
        Insert: {
          attempts?: number
          channel: string
          created_at?: string
          id?: string
          last_error?: string | null
          next_retry_at?: string | null
          notification_id: string
          sent_at?: string | null
          status?: string
        }
        Update: {
          attempts?: number
          channel?: string
          created_at?: string
          id?: string
          last_error?: string | null
          next_retry_at?: string | null
          notification_id?: string
          sent_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_deliveries_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_preferences: {
        Row: {
          category: string | null
          channel_email: boolean
          channel_in_app: boolean
          channel_push: boolean
          channel_telegram: boolean
          email_consent_at: string | null
          frequency_mode: string
          id: string
          push_consent_at: string | null
          quiet_hours_enabled: boolean
          quiet_hours_end: string
          quiet_hours_start: string
          quiet_hours_timezone: string
          site_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          category?: string | null
          channel_email?: boolean
          channel_in_app?: boolean
          channel_push?: boolean
          channel_telegram?: boolean
          email_consent_at?: string | null
          frequency_mode?: string
          id?: string
          push_consent_at?: string | null
          quiet_hours_enabled?: boolean
          quiet_hours_end?: string
          quiet_hours_start?: string
          quiet_hours_timezone?: string
          site_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          category?: string | null
          channel_email?: boolean
          channel_in_app?: boolean
          channel_push?: boolean
          channel_telegram?: boolean
          email_consent_at?: string | null
          frequency_mode?: string
          id?: string
          push_consent_at?: string | null
          quiet_hours_enabled?: boolean
          quiet_hours_end?: string
          quiet_hours_start?: string
          quiet_hours_timezone?: string
          site_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_preferences_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_types: {
        Row: {
          cooldown_secs: number | null
          dedup_key: string | null
          description: string | null
          domain: string
          group_key: string | null
          min_role: string
          phase: number
          priority: number
          title_template: string
          type: string
        }
        Insert: {
          cooldown_secs?: number | null
          dedup_key?: string | null
          description?: string | null
          domain: string
          group_key?: string | null
          min_role?: string
          phase?: number
          priority: number
          title_template: string
          type: string
        }
        Update: {
          cooldown_secs?: number | null
          dedup_key?: string | null
          description?: string | null
          domain?: string
          group_key?: string | null
          min_role?: string
          phase?: number
          priority?: number
          title_template?: string
          type?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          action_href: string | null
          created_at: string
          dedup_key: string | null
          dismissed_at: string | null
          domain: string
          expired_at: string | null
          group_key: string | null
          id: string
          message: string | null
          payload: Json | null
          priority: number
          read_at: string | null
          site_id: string
          snoozed_until: string | null
          suggested_action: string | null
          title: string
          type: string
          user_id: string | null
        }
        Insert: {
          action_href?: string | null
          created_at?: string
          dedup_key?: string | null
          dismissed_at?: string | null
          domain: string
          expired_at?: string | null
          group_key?: string | null
          id?: string
          message?: string | null
          payload?: Json | null
          priority: number
          read_at?: string | null
          site_id: string
          snoozed_until?: string | null
          suggested_action?: string | null
          title: string
          type: string
          user_id?: string | null
        }
        Update: {
          action_href?: string | null
          created_at?: string
          dedup_key?: string | null
          dismissed_at?: string | null
          domain?: string
          expired_at?: string | null
          group_key?: string | null
          id?: string
          message?: string | null
          payload?: Json | null
          priority?: number
          read_at?: string | null
          site_id?: string
          snoozed_until?: string | null
          suggested_action?: string | null
          title?: string
          type?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notifications_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      obs_ai_access_log: {
        Row: {
          action: string
          at: string
          id: number
          included_private: boolean
          key_id: string | null
          origin: string
          output_chars: number | null
          params: Json
          result: string
          site_id: string
          user_id: string | null
        }
        Insert: {
          action: string
          at?: string
          id?: never
          included_private: boolean
          key_id?: string | null
          origin: string
          output_chars?: number | null
          params?: Json
          result: string
          site_id: string
          user_id?: string | null
        }
        Update: {
          action?: string
          at?: string
          id?: never
          included_private?: boolean
          key_id?: string | null
          origin?: string
          output_chars?: number | null
          params?: Json
          result?: string
          site_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "obs_ai_access_log_key_id_fkey"
            columns: ["key_id"]
            isOneToOne: false
            referencedRelation: "pipeline_api_keys"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "obs_ai_access_log_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      obs_ai_conexoes: {
        Row: {
          cliente: string
          created_at: string
          id: string
          key_id: string
          liberacao_id: string
          revogada_por: string | null
          revoked_at: string | null
          site_id: string
          user_id: string
        }
        Insert: {
          cliente: string
          created_at?: string
          id?: string
          key_id: string
          liberacao_id: string
          revogada_por?: string | null
          revoked_at?: string | null
          site_id: string
          user_id: string
        }
        Update: {
          cliente?: string
          created_at?: string
          id?: string
          key_id?: string
          liberacao_id?: string
          revogada_por?: string | null
          revoked_at?: string | null
          site_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "obs_ai_conexoes_key_id_fkey"
            columns: ["key_id"]
            isOneToOne: true
            referencedRelation: "pipeline_api_keys"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "obs_ai_conexoes_liberacao_fk"
            columns: ["liberacao_id", "site_id"]
            isOneToOne: false
            referencedRelation: "obs_ai_liberacoes"
            referencedColumns: ["id", "site_id"]
          },
          {
            foreignKeyName: "obs_ai_conexoes_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      obs_ai_liberacoes: {
        Row: {
          bloqueios: string[]
          created_at: string
          expires_at: string
          id: string
          revogada_por: string | null
          revoked_at: string | null
          site_id: string
          user_id: string
        }
        Insert: {
          bloqueios?: string[]
          created_at?: string
          expires_at: string
          id?: string
          revogada_por?: string | null
          revoked_at?: string | null
          site_id: string
          user_id: string
        }
        Update: {
          bloqueios?: string[]
          created_at?: string
          expires_at?: string
          id?: string
          revogada_por?: string | null
          revoked_at?: string | null
          site_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "obs_ai_liberacoes_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      obs_ai_oauth_clientes: {
        Row: {
          aprovado_em: string | null
          client_id: string
          cliente: string | null
          created_at: string
          redirect_uris: string[]
        }
        Insert: {
          aprovado_em?: string | null
          client_id: string
          cliente?: string | null
          created_at?: string
          redirect_uris: string[]
        }
        Update: {
          aprovado_em?: string | null
          client_id?: string
          cliente?: string | null
          created_at?: string
          redirect_uris?: string[]
        }
        Relationships: []
      }
      obs_ai_oauth_pedidos: {
        Row: {
          client_id: string
          code_challenge: string
          consumido_em: string | null
          created_at: string
          expires_at: string
          hash: string
          redirect_uri: string
          resource: string
          scope: string
          site_id: string
          state: string | null
        }
        Insert: {
          client_id: string
          code_challenge: string
          consumido_em?: string | null
          created_at?: string
          expires_at: string
          hash: string
          redirect_uri: string
          resource: string
          scope: string
          site_id: string
          state?: string | null
        }
        Update: {
          client_id?: string
          code_challenge?: string
          consumido_em?: string | null
          created_at?: string
          expires_at?: string
          hash?: string
          redirect_uri?: string
          resource?: string
          scope?: string
          site_id?: string
          state?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "obs_ai_oauth_pedidos_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      obs_ai_oauth_tokens: {
        Row: {
          client_id: string
          code_challenge: string | null
          conexao_id: string
          created_at: string
          expires_at: string
          familia: string
          hash: string
          id: string
          redirect_uri: string | null
          revoked_at: string | null
          tipo: string
          used_at: string | null
        }
        Insert: {
          client_id: string
          code_challenge?: string | null
          conexao_id: string
          created_at?: string
          expires_at: string
          familia: string
          hash: string
          id?: string
          redirect_uri?: string | null
          revoked_at?: string | null
          tipo: string
          used_at?: string | null
        }
        Update: {
          client_id?: string
          code_challenge?: string | null
          conexao_id?: string
          created_at?: string
          expires_at?: string
          familia?: string
          hash?: string
          id?: string
          redirect_uri?: string | null
          revoked_at?: string | null
          tipo?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "obs_ai_oauth_tokens_conexao_id_fkey"
            columns: ["conexao_id"]
            isOneToOne: false
            referencedRelation: "obs_ai_conexoes"
            referencedColumns: ["id"]
          },
        ]
      }
      obs_ai_rate: {
        Row: {
          bucket: string
          grain: string
          key_id: string
          n: number
        }
        Insert: {
          bucket: string
          grain: string
          key_id: string
          n?: number
        }
        Update: {
          bucket?: string
          grain?: string
          key_id?: string
          n?: number
        }
        Relationships: [
          {
            foreignKeyName: "obs_ai_rate_key_id_fkey"
            columns: ["key_id"]
            isOneToOne: false
            referencedRelation: "pipeline_api_keys"
            referencedColumns: ["id"]
          },
        ]
      }
      obs_ai_rate_ip: {
        Row: {
          bucket: string
          grain: string
          ip_hash: string
          n: number
        }
        Insert: {
          bucket: string
          grain: string
          ip_hash: string
          n?: number
        }
        Update: {
          bucket?: string
          grain?: string
          ip_hash?: string
          n?: number
        }
        Relationships: []
      }
      obs_ai_rate_pessoa: {
        Row: {
          bucket: string
          n: number
          user_id: string
        }
        Insert: {
          bucket: string
          n?: number
          user_id: string
        }
        Update: {
          bucket?: string
          n?: number
          user_id?: string
        }
        Relationships: []
      }
      obs_archive_absence: {
        Row: {
          alvo: string
          alvo_id: number | null
          b2_absent_at: string | null
          b2_checked_at: string | null
          b2_nomes: string[]
          b2_present_at: string | null
          canal_ref: string | null
          created_at: string
          e_prefixo: boolean
          encerrada_at: string | null
          filho: string
          id: number
          liberado_em: string | null
          nas_absent_at: string | null
          nas_absent_first_at: string | null
          nas_last_absent_at: string | null
          nas_present_at: string | null
          nova_caminho: string | null
          nova_sha256: string | null
          prefixo: string
          sha256: string | null
          site_id: string
          snap_absent_at: string | null
          snap_checked_at: string | null
          snap_motivo: string | null
          snap_oldest: string | null
          unidade_id: string | null
        }
        Insert: {
          alvo: string
          alvo_id?: number | null
          b2_absent_at?: string | null
          b2_checked_at?: string | null
          b2_nomes?: string[]
          b2_present_at?: string | null
          canal_ref?: string | null
          created_at?: string
          e_prefixo: boolean
          encerrada_at?: string | null
          filho: string
          id?: never
          liberado_em?: string | null
          nas_absent_at?: string | null
          nas_absent_first_at?: string | null
          nas_last_absent_at?: string | null
          nas_present_at?: string | null
          nova_caminho?: string | null
          nova_sha256?: string | null
          prefixo: string
          sha256?: string | null
          site_id: string
          snap_absent_at?: string | null
          snap_checked_at?: string | null
          snap_motivo?: string | null
          snap_oldest?: string | null
          unidade_id?: string | null
        }
        Update: {
          alvo?: string
          alvo_id?: number | null
          b2_absent_at?: string | null
          b2_checked_at?: string | null
          b2_nomes?: string[]
          b2_present_at?: string | null
          canal_ref?: string | null
          created_at?: string
          e_prefixo?: boolean
          encerrada_at?: string | null
          filho?: string
          id?: never
          liberado_em?: string | null
          nas_absent_at?: string | null
          nas_absent_first_at?: string | null
          nas_last_absent_at?: string | null
          nas_present_at?: string | null
          nova_caminho?: string | null
          nova_sha256?: string | null
          prefixo?: string
          sha256?: string | null
          site_id?: string
          snap_absent_at?: string | null
          snap_checked_at?: string | null
          snap_motivo?: string | null
          snap_oldest?: string | null
          unidade_id?: string | null
        }
        Relationships: []
      }
      obs_archive_b2_files: {
        Row: {
          arquivo_id: string
          class: string
          ilegivel_at: string | null
          last_attempt_at: string | null
          last_attempt_result: string | null
          last_attempt_run: string | null
          last_ok_at: string | null
          last_ok_file_id: string | null
          last_ok_upload_ts: number | null
          last_ok_via: string | null
          month: string
          pending_mismatch: Json | null
          pending_run: string | null
          pending_since: string | null
          site_id: string
        }
        Insert: {
          arquivo_id: string
          class: string
          ilegivel_at?: string | null
          last_attempt_at?: string | null
          last_attempt_result?: string | null
          last_attempt_run?: string | null
          last_ok_at?: string | null
          last_ok_file_id?: string | null
          last_ok_upload_ts?: number | null
          last_ok_via?: string | null
          month: string
          pending_mismatch?: Json | null
          pending_run?: string | null
          pending_since?: string | null
          site_id: string
        }
        Update: {
          arquivo_id?: string
          class?: string
          ilegivel_at?: string | null
          last_attempt_at?: string | null
          last_attempt_result?: string | null
          last_attempt_run?: string | null
          last_ok_at?: string | null
          last_ok_file_id?: string | null
          last_ok_upload_ts?: number | null
          last_ok_via?: string | null
          month?: string
          pending_mismatch?: Json | null
          pending_run?: string | null
          pending_since?: string | null
          site_id?: string
        }
        Relationships: []
      }
      obs_archive_b2_runs: {
        Row: {
          batimento_em: string | null
          canary_days: Json
          canary_ok: Json
          completo_desde: string | null
          completo_fechado_em: string | null
          cursor_aceito: string | null
          estado: string
          expires_at: string
          file_id_recusado: boolean
          files_reported: number
          id: string
          modo: string
          negative_filho: string
          negative_name: string
          negative_ok: boolean | null
          paginas: Json
          paginas_aceitas: number
          paginas_total: number | null
          parou_no_teto: string | null
          retomado_de: string | null
          site_id: string
          started_at: string
        }
        Insert: {
          batimento_em?: string | null
          canary_days: Json
          canary_ok?: Json
          completo_desde?: string | null
          completo_fechado_em?: string | null
          cursor_aceito?: string | null
          estado?: string
          expires_at: string
          file_id_recusado?: boolean
          files_reported?: number
          id?: string
          modo: string
          negative_filho: string
          negative_name: string
          negative_ok?: boolean | null
          paginas?: Json
          paginas_aceitas?: number
          paginas_total?: number | null
          parou_no_teto?: string | null
          retomado_de?: string | null
          site_id: string
          started_at?: string
        }
        Update: {
          batimento_em?: string | null
          canary_days?: Json
          canary_ok?: Json
          completo_desde?: string | null
          completo_fechado_em?: string | null
          cursor_aceito?: string | null
          estado?: string
          expires_at?: string
          file_id_recusado?: boolean
          files_reported?: number
          id?: string
          modo?: string
          negative_filho?: string
          negative_name?: string
          negative_ok?: boolean | null
          paginas?: Json
          paginas_aceitas?: number
          paginas_total?: number | null
          parou_no_teto?: string | null
          retomado_de?: string | null
          site_id?: string
          started_at?: string
        }
        Relationships: []
      }
      obs_archive_batches: {
        Row: {
          batch: string
          blob_bytes: number | null
          blob_count: number | null
          blob_missing: number | null
          blob_urls_pending: string[] | null
          channel_label: string | null
          channel_ref: string
          closed_at: string | null
          closed_reason: string | null
          control_sum: number | null
          csv_sha256: string
          deleted_at: string | null
          exported_at: string
          file_sha256: string
          id: number
          kind: string
          nas_confirmed_at: string | null
          nas_confirmed_by: string | null
          period_end: string
          period_start: string
          row_count: number
          rows_deleted: number | null
          site_id: string
          table_name: string
          verified_at: string | null
        }
        Insert: {
          batch: string
          blob_bytes?: number | null
          blob_count?: number | null
          blob_missing?: number | null
          blob_urls_pending?: string[] | null
          channel_label?: string | null
          channel_ref: string
          closed_at?: string | null
          closed_reason?: string | null
          control_sum?: number | null
          csv_sha256: string
          deleted_at?: string | null
          exported_at: string
          file_sha256: string
          id?: never
          kind?: string
          nas_confirmed_at?: string | null
          nas_confirmed_by?: string | null
          period_end: string
          period_start: string
          row_count: number
          rows_deleted?: number | null
          site_id: string
          table_name: string
          verified_at?: string | null
        }
        Update: {
          batch?: string
          blob_bytes?: number | null
          blob_count?: number | null
          blob_missing?: number | null
          blob_urls_pending?: string[] | null
          channel_label?: string | null
          channel_ref?: string
          closed_at?: string | null
          closed_reason?: string | null
          control_sum?: number | null
          csv_sha256?: string
          deleted_at?: string | null
          exported_at?: string
          file_sha256?: string
          id?: never
          kind?: string
          nas_confirmed_at?: string | null
          nas_confirmed_by?: string | null
          period_end?: string
          period_start?: string
          row_count?: number
          rows_deleted?: number | null
          site_id?: string
          table_name?: string
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "obs_archive_batches_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      obs_archive_canaries: {
        Row: {
          b2_failed_at: string | null
          b2_file_id: string | null
          b2_ok_at: string | null
          dia: string
          filho: string
          informed_at: string
          regravado_at: string | null
          sha256: string
          site_id: string
        }
        Insert: {
          b2_failed_at?: string | null
          b2_file_id?: string | null
          b2_ok_at?: string | null
          dia: string
          filho: string
          informed_at?: string
          regravado_at?: string | null
          sha256: string
          site_id: string
        }
        Update: {
          b2_failed_at?: string | null
          b2_file_id?: string | null
          b2_ok_at?: string | null
          dia?: string
          filho?: string
          informed_at?: string
          regravado_at?: string | null
          sha256?: string
          site_id?: string
        }
        Relationships: []
      }
      obs_archive_channel_removals: {
        Row: {
          archive_decision: string
          b2_absent_at: string | null
          blobs_pending: string[]
          bytes_at_removal: number
          channel_ref: string
          completed_at: string | null
          decided_at: string
          decided_by: string | null
          declared_xid: unknown
          first_month: string | null
          last_month: string | null
          marcado_rodado_em: string | null
          name_at_removal: string | null
          nas_absent_at: string | null
          nas_absent_first_at: string | null
          nas_last_absent_at: string | null
          online_thumbs_known: boolean
          reappeared_at: string | null
          reappeared_count: number
          removed_at: string | null
          removed_by: string | null
          removed_item_id: number | null
          removed_via: string
          site_id: string
          snapshots_clear_on: string | null
          thumbs_unknown_ack_at: string | null
          units_at_removal: number
          youtube_channel_id: string | null
        }
        Insert: {
          archive_decision: string
          b2_absent_at?: string | null
          blobs_pending?: string[]
          bytes_at_removal?: number
          channel_ref: string
          completed_at?: string | null
          decided_at: string
          decided_by?: string | null
          declared_xid?: unknown
          first_month?: string | null
          last_month?: string | null
          marcado_rodado_em?: string | null
          name_at_removal?: string | null
          nas_absent_at?: string | null
          nas_absent_first_at?: string | null
          nas_last_absent_at?: string | null
          online_thumbs_known: boolean
          reappeared_at?: string | null
          reappeared_count?: number
          removed_at?: string | null
          removed_by?: string | null
          removed_item_id?: number | null
          removed_via: string
          site_id: string
          snapshots_clear_on?: string | null
          thumbs_unknown_ack_at?: string | null
          units_at_removal?: number
          youtube_channel_id?: string | null
        }
        Update: {
          archive_decision?: string
          b2_absent_at?: string | null
          blobs_pending?: string[]
          bytes_at_removal?: number
          channel_ref?: string
          completed_at?: string | null
          decided_at?: string
          decided_by?: string | null
          declared_xid?: unknown
          first_month?: string | null
          last_month?: string | null
          marcado_rodado_em?: string | null
          name_at_removal?: string | null
          nas_absent_at?: string | null
          nas_absent_first_at?: string | null
          nas_last_absent_at?: string | null
          online_thumbs_known?: boolean
          reappeared_at?: string | null
          reappeared_count?: number
          removed_at?: string | null
          removed_by?: string | null
          removed_item_id?: number | null
          removed_via?: string
          site_id?: string
          snapshots_clear_on?: string | null
          thumbs_unknown_ack_at?: string | null
          units_at_removal?: number
          youtube_channel_id?: string | null
        }
        Relationships: []
      }
      obs_archive_heartbeat: {
        Row: {
          free_bytes: Json | null
          last_error: string | null
          last_poll_at: string | null
          machine_time: string | null
          mounts_ok: Json | null
          nas_checked_at: string | null
          nas_ok: boolean | null
          sentinel_ok: Json | null
          site_id: string
          stopped_at_cap: string | null
          total_bytes: Json | null
          updated_at: string | null
          version: string | null
          worker: string
        }
        Insert: {
          free_bytes?: Json | null
          last_error?: string | null
          last_poll_at?: string | null
          machine_time?: string | null
          mounts_ok?: Json | null
          nas_checked_at?: string | null
          nas_ok?: boolean | null
          sentinel_ok?: Json | null
          site_id: string
          stopped_at_cap?: string | null
          total_bytes?: Json | null
          updated_at?: string | null
          version?: string | null
          worker: string
        }
        Update: {
          free_bytes?: Json | null
          last_error?: string | null
          last_poll_at?: string | null
          machine_time?: string | null
          mounts_ok?: Json | null
          nas_checked_at?: string | null
          nas_ok?: boolean | null
          sentinel_ok?: Json | null
          site_id?: string
          stopped_at_cap?: string | null
          total_bytes?: Json | null
          updated_at?: string | null
          version?: string | null
          worker?: string
        }
        Relationships: []
      }
      obs_archive_item_targets: {
        Row: {
          channel_ref: string
          class: string
          created_at: string
          done_at: string | null
          esperadas: number | null
          estado: string
          from_unit_id: string
          from_version: number
          geracao: number
          id: number
          item_id: number | null
          item_kind: string
          item_refs: string[]
          keys: string[]
          keys_n: number | null
          month: string
          motivo: string | null
          motivo_fim: string | null
          rows_removed: number | null
          site_id: string
          table_name: string
          to_unit_id: string | null
          to_version: number | null
          updated_at: string
        }
        Insert: {
          channel_ref: string
          class: string
          created_at?: string
          done_at?: string | null
          esperadas?: number | null
          estado?: string
          from_unit_id: string
          from_version: number
          geracao?: number
          id?: never
          item_id?: number | null
          item_kind: string
          item_refs: string[]
          keys: string[]
          keys_n?: number | null
          month: string
          motivo?: string | null
          motivo_fim?: string | null
          rows_removed?: number | null
          site_id: string
          table_name: string
          to_unit_id?: string | null
          to_version?: number | null
          updated_at?: string
        }
        Update: {
          channel_ref?: string
          class?: string
          created_at?: string
          done_at?: string | null
          esperadas?: number | null
          estado?: string
          from_unit_id?: string
          from_version?: number
          geracao?: number
          id?: never
          item_id?: number | null
          item_kind?: string
          item_refs?: string[]
          keys?: string[]
          keys_n?: number | null
          month?: string
          motivo?: string | null
          motivo_fim?: string | null
          rows_removed?: number | null
          site_id?: string
          table_name?: string
          to_unit_id?: string | null
          to_version?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      obs_archive_m9_interruptor: {
        Row: {
          ligado: boolean
          ligado_em: string | null
          ligado_por: string | null
          site_id: string
        }
        Insert: {
          ligado?: boolean
          ligado_em?: string | null
          ligado_por?: string | null
          site_id: string
        }
        Update: {
          ligado?: boolean
          ligado_em?: string | null
          ligado_por?: string | null
          site_id?: string
        }
        Relationships: []
      }
      obs_archive_months: {
        Row: {
          b2_attested_at: string | null
          b2_attested_by: string | null
          b2_attested_via: string | null
          b2_dono_by: string | null
          b2_dono_manifest_sha256: string | null
          b2_dono_ok_at: string | null
          b2_forja_diverged_at: string | null
          b2_forja_manifest_sha256: string | null
          b2_forja_ok_at: string | null
          b2_last_attempt_at: string | null
          b2_last_attempt_result: string | null
          b2_last_attempt_via: string | null
          b2_manifest_sha256: string | null
          b2_withdrawn_at: string | null
          b2_withdrawn_reason: string | null
          b2_withdrawn_via: string | null
          bytes_freed: number | null
          class: string
          closed_at: string | null
          closed_by: string | null
          days_in_month: number | null
          days_measured: number | null
          detached_at: string | null
          detached_by: string | null
          drop_mode: string | null
          dropped_at: string | null
          dropped_by: string | null
          id: string
          manifest_bytes: number | null
          manifest_created_at: string | null
          manifest_list_bytes: number | null
          manifest_list_sha256: string | null
          manifest_nas_attested_at: string | null
          manifest_nas_reported_at: string | null
          manifest_nas_withdrawn_at: string | null
          manifest_received_at: string | null
          manifest_received_papers: string[]
          manifest_sha256: string | null
          manifest_version: number | null
          month: string
          nas_attested_at: string | null
          reattach_out_of_order: boolean
          reattached_at: string | null
          rows_dropped: number | null
          rows_total: number | null
          sealed_at: string | null
          sealed_kind: string | null
          sealed_version: number | null
          site_id: string
          table_name: string
          units_empty: number | null
          units_total: number | null
          unsealed_at: string | null
          unsealed_reason: string | null
        }
        Insert: {
          b2_attested_at?: string | null
          b2_attested_by?: string | null
          b2_attested_via?: string | null
          b2_dono_by?: string | null
          b2_dono_manifest_sha256?: string | null
          b2_dono_ok_at?: string | null
          b2_forja_diverged_at?: string | null
          b2_forja_manifest_sha256?: string | null
          b2_forja_ok_at?: string | null
          b2_last_attempt_at?: string | null
          b2_last_attempt_result?: string | null
          b2_last_attempt_via?: string | null
          b2_manifest_sha256?: string | null
          b2_withdrawn_at?: string | null
          b2_withdrawn_reason?: string | null
          b2_withdrawn_via?: string | null
          bytes_freed?: number | null
          class: string
          closed_at?: string | null
          closed_by?: string | null
          days_in_month?: number | null
          days_measured?: number | null
          detached_at?: string | null
          detached_by?: string | null
          drop_mode?: string | null
          dropped_at?: string | null
          dropped_by?: string | null
          id?: string
          manifest_bytes?: number | null
          manifest_created_at?: string | null
          manifest_list_bytes?: number | null
          manifest_list_sha256?: string | null
          manifest_nas_attested_at?: string | null
          manifest_nas_reported_at?: string | null
          manifest_nas_withdrawn_at?: string | null
          manifest_received_at?: string | null
          manifest_received_papers?: string[]
          manifest_sha256?: string | null
          manifest_version?: number | null
          month: string
          nas_attested_at?: string | null
          reattach_out_of_order?: boolean
          reattached_at?: string | null
          rows_dropped?: number | null
          rows_total?: number | null
          sealed_at?: string | null
          sealed_kind?: string | null
          sealed_version?: number | null
          site_id: string
          table_name: string
          units_empty?: number | null
          units_total?: number | null
          unsealed_at?: string | null
          unsealed_reason?: string | null
        }
        Update: {
          b2_attested_at?: string | null
          b2_attested_by?: string | null
          b2_attested_via?: string | null
          b2_dono_by?: string | null
          b2_dono_manifest_sha256?: string | null
          b2_dono_ok_at?: string | null
          b2_forja_diverged_at?: string | null
          b2_forja_manifest_sha256?: string | null
          b2_forja_ok_at?: string | null
          b2_last_attempt_at?: string | null
          b2_last_attempt_result?: string | null
          b2_last_attempt_via?: string | null
          b2_manifest_sha256?: string | null
          b2_withdrawn_at?: string | null
          b2_withdrawn_reason?: string | null
          b2_withdrawn_via?: string | null
          bytes_freed?: number | null
          class?: string
          closed_at?: string | null
          closed_by?: string | null
          days_in_month?: number | null
          days_measured?: number | null
          detached_at?: string | null
          detached_by?: string | null
          drop_mode?: string | null
          dropped_at?: string | null
          dropped_by?: string | null
          id?: string
          manifest_bytes?: number | null
          manifest_created_at?: string | null
          manifest_list_bytes?: number | null
          manifest_list_sha256?: string | null
          manifest_nas_attested_at?: string | null
          manifest_nas_reported_at?: string | null
          manifest_nas_withdrawn_at?: string | null
          manifest_received_at?: string | null
          manifest_received_papers?: string[]
          manifest_sha256?: string | null
          manifest_version?: number | null
          month?: string
          nas_attested_at?: string | null
          reattach_out_of_order?: boolean
          reattached_at?: string | null
          rows_dropped?: number | null
          rows_total?: number | null
          sealed_at?: string | null
          sealed_kind?: string | null
          sealed_version?: number | null
          site_id?: string
          table_name?: string
          units_empty?: number | null
          units_total?: number | null
          unsealed_at?: string | null
          unsealed_reason?: string | null
        }
        Relationships: []
      }
      obs_archive_prechecks: {
        Row: {
          channel_ref: string
          checked_at: string
          class: string
          month: string
          row_digest: number | null
          site_id: string
          table_name: string
        }
        Insert: {
          channel_ref: string
          checked_at?: string
          class: string
          month: string
          row_digest?: number | null
          site_id: string
          table_name: string
        }
        Update: {
          channel_ref?: string
          checked_at?: string
          class?: string
          month?: string
          row_digest?: number | null
          site_id?: string
          table_name?: string
        }
        Relationships: []
      }
      obs_archive_purges: {
        Row: {
          channel_ref: string
          class: string
          done_at: string
          from_version: number
          id: string
          month: string
          rows_removed: number
          site_id: string
          table_name: string
          to_version: number
        }
        Insert: {
          channel_ref: string
          class: string
          done_at?: string
          from_version: number
          id?: string
          month: string
          rows_removed: number
          site_id: string
          table_name: string
          to_version: number
        }
        Update: {
          channel_ref?: string
          class?: string
          done_at?: string
          from_version?: number
          id?: string
          month?: string
          rows_removed?: number
          site_id?: string
          table_name?: string
          to_version?: number
        }
        Relationships: []
      }
      obs_archive_rehearsal: {
        Row: {
          comments: number | null
          hour_slot: string
          likes: number | null
          site_id: string
          synthetic: boolean
          taken_at: string
          video_id: string
          views: number
        }
        Insert: {
          comments?: number | null
          hour_slot: string
          likes?: number | null
          site_id: string
          synthetic?: boolean
          taken_at: string
          video_id: string
          views: number
        }
        Update: {
          comments?: number | null
          hour_slot?: string
          likes?: number | null
          site_id?: string
          synthetic?: boolean
          taken_at?: string
          video_id?: string
          views?: number
        }
        Relationships: []
      }
      obs_archive_restores: {
        Row: {
          chave: string
          class: string
          diff_rows: number
          done_at: string
          done_by: string
          id: string
          manifest_sha256: string | null
          month: string | null
          origem: string
          rows_restored: number
          schema_fp: string
          site_id: string
          table_name: string
          units_checked: number
        }
        Insert: {
          chave: string
          class: string
          diff_rows: number
          done_at?: string
          done_by: string
          id?: string
          manifest_sha256?: string | null
          month?: string | null
          origem: string
          rows_restored: number
          schema_fp: string
          site_id: string
          table_name: string
          units_checked: number
        }
        Update: {
          chave?: string
          class?: string
          diff_rows?: number
          done_at?: string
          done_by?: string
          id?: string
          manifest_sha256?: string | null
          month?: string | null
          origem?: string
          rows_restored?: number
          schema_fp?: string
          site_id?: string
          table_name?: string
          units_checked?: number
        }
        Relationships: []
      }
      obs_archive_summaries: {
        Row: {
          canal_bytes: number | null
          canal_rows: number | null
          canal_sha256: string | null
          channel_ref: string
          class: string
          empty: boolean
          exported_at: string
          ficha_bytes: number | null
          ficha_rows: number | null
          ficha_sha256: string | null
          id: string
          lost_at: string | null
          month: string
          nas_attested_at: string | null
          nas_reported_at: string | null
          nas_unreadable_at: string | null
          nas_withdrawn_at: string | null
          nas_withdrawn_reason: string | null
          origem: string
          purge_ref: string | null
          purged_at: string | null
          purged_by: string | null
          received_at: string | null
          received_papers: string[]
          site_id: string
          superseded_at: string | null
          unit_hashes: Json
          version: number
          video_bytes: number | null
          video_rows: number | null
          video_sha256: string | null
        }
        Insert: {
          canal_bytes?: number | null
          canal_rows?: number | null
          canal_sha256?: string | null
          channel_ref: string
          class: string
          empty: boolean
          exported_at?: string
          ficha_bytes?: number | null
          ficha_rows?: number | null
          ficha_sha256?: string | null
          id?: string
          lost_at?: string | null
          month: string
          nas_attested_at?: string | null
          nas_reported_at?: string | null
          nas_unreadable_at?: string | null
          nas_withdrawn_at?: string | null
          nas_withdrawn_reason?: string | null
          origem?: string
          purge_ref?: string | null
          purged_at?: string | null
          purged_by?: string | null
          received_at?: string | null
          received_papers?: string[]
          site_id: string
          superseded_at?: string | null
          unit_hashes: Json
          version: number
          video_bytes?: number | null
          video_rows?: number | null
          video_sha256?: string | null
        }
        Update: {
          canal_bytes?: number | null
          canal_rows?: number | null
          canal_sha256?: string | null
          channel_ref?: string
          class?: string
          empty?: boolean
          exported_at?: string
          ficha_bytes?: number | null
          ficha_rows?: number | null
          ficha_sha256?: string | null
          id?: string
          lost_at?: string | null
          month?: string
          nas_attested_at?: string | null
          nas_reported_at?: string | null
          nas_unreadable_at?: string | null
          nas_withdrawn_at?: string | null
          nas_withdrawn_reason?: string | null
          origem?: string
          purge_ref?: string | null
          purged_at?: string | null
          purged_by?: string | null
          received_at?: string | null
          received_papers?: string[]
          site_id?: string
          superseded_at?: string | null
          unit_hashes?: Json
          version?: number
          video_bytes?: number | null
          video_rows?: number | null
          video_sha256?: string | null
        }
        Relationships: []
      }
      obs_archive_sweeps: {
        Row: {
          due_since: string
          finished_at: string | null
          id: string
          motivo: string
          nas_back_at: string | null
          site_id: string
          started_at: string | null
        }
        Insert: {
          due_since: string
          finished_at?: string | null
          id?: string
          motivo: string
          nas_back_at?: string | null
          site_id: string
          started_at?: string | null
        }
        Update: {
          due_since?: string
          finished_at?: string | null
          id?: string
          motivo?: string
          nas_back_at?: string | null
          site_id?: string
          started_at?: string | null
        }
        Relationships: []
      }
      obs_archive_switch: {
        Row: {
          armed_at: string | null
          armed_by: string | null
          class: string
          disarm_detail: Json | null
          disarm_month: string | null
          disarm_reason: string | null
          disarm_seen_at: string | null
          disarmed_at: string | null
          expires_at: string | null
          first_month: string | null
          first_month_at: string | null
          last_sim_at: string | null
          refusals_b2: number
          refusals_nas: number
          sims_seen: number
          site_id: string
        }
        Insert: {
          armed_at?: string | null
          armed_by?: string | null
          class: string
          disarm_detail?: Json | null
          disarm_month?: string | null
          disarm_reason?: string | null
          disarm_seen_at?: string | null
          disarmed_at?: string | null
          expires_at?: string | null
          first_month?: string | null
          first_month_at?: string | null
          last_sim_at?: string | null
          refusals_b2?: number
          refusals_nas?: number
          sims_seen?: number
          site_id: string
        }
        Update: {
          armed_at?: string | null
          armed_by?: string | null
          class?: string
          disarm_detail?: Json | null
          disarm_month?: string | null
          disarm_reason?: string | null
          disarm_seen_at?: string | null
          disarmed_at?: string | null
          expires_at?: string | null
          first_month?: string | null
          first_month_at?: string | null
          last_sim_at?: string | null
          refusals_b2?: number
          refusals_nas?: number
          sims_seen?: number
          site_id?: string
        }
        Relationships: []
      }
      obs_archive_unit_attachments: {
        Row: {
          blob_url: string | null
          channel_ref: string
          class: string
          estado: string
          ext: string | null
          file_bytes: number | null
          id: string
          missing_first_at: string | null
          missing_last_at: string | null
          nas_attested_at: string | null
          nas_withdrawn_at: string | null
          nas_withdrawn_reason: string | null
          origin_url: string
          received_at: string | null
          sha256: string | null
          site_id: string
          unit_id: string
        }
        Insert: {
          blob_url?: string | null
          channel_ref: string
          class?: string
          estado?: string
          ext?: string | null
          file_bytes?: number | null
          id?: string
          missing_first_at?: string | null
          missing_last_at?: string | null
          nas_attested_at?: string | null
          nas_withdrawn_at?: string | null
          nas_withdrawn_reason?: string | null
          origin_url: string
          received_at?: string | null
          sha256?: string | null
          site_id: string
          unit_id: string
        }
        Update: {
          blob_url?: string | null
          channel_ref?: string
          class?: string
          estado?: string
          ext?: string | null
          file_bytes?: number | null
          id?: string
          missing_first_at?: string | null
          missing_last_at?: string | null
          nas_attested_at?: string | null
          nas_withdrawn_at?: string | null
          nas_withdrawn_reason?: string | null
          origin_url?: string
          received_at?: string | null
          sha256?: string | null
          site_id?: string
          unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "obs_archive_unit_attachments_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "obs_archive_units"
            referencedColumns: ["id"]
          },
        ]
      }
      obs_archive_unit_parts: {
        Row: {
          control_sum: number | null
          csv_sha256: string
          file_bytes: number
          max_key: string | null
          min_key: string | null
          nas_attested_at: string | null
          nas_reported_at: string | null
          nas_unreadable_at: string | null
          nas_withdrawn_at: string | null
          nas_withdrawn_reason: string | null
          part: number
          received_at: string | null
          received_control_sum: number | null
          received_row_count: number | null
          received_sha256: string | null
          row_count: number
          row_offset: number
          sha256_bytes: string
          unit_id: string
        }
        Insert: {
          control_sum?: number | null
          csv_sha256: string
          file_bytes: number
          max_key?: string | null
          min_key?: string | null
          nas_attested_at?: string | null
          nas_reported_at?: string | null
          nas_unreadable_at?: string | null
          nas_withdrawn_at?: string | null
          nas_withdrawn_reason?: string | null
          part: number
          received_at?: string | null
          received_control_sum?: number | null
          received_row_count?: number | null
          received_sha256?: string | null
          row_count: number
          row_offset: number
          sha256_bytes: string
          unit_id: string
        }
        Update: {
          control_sum?: number | null
          csv_sha256?: string
          file_bytes?: number
          max_key?: string | null
          min_key?: string | null
          nas_attested_at?: string | null
          nas_reported_at?: string | null
          nas_unreadable_at?: string | null
          nas_withdrawn_at?: string | null
          nas_withdrawn_reason?: string | null
          part?: number
          received_at?: string | null
          received_control_sum?: number | null
          received_row_count?: number | null
          received_sha256?: string | null
          row_count?: number
          row_offset?: number
          sha256_bytes?: string
          unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "obs_archive_unit_parts_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "obs_archive_units"
            referencedColumns: ["id"]
          },
        ]
      }
      obs_archive_units: {
        Row: {
          absent_first_at: string | null
          absent_last_at: string | null
          channel_ref: string
          class: string
          control_sum: number | null
          csv_sha256: string | null
          dropped_at: string | null
          dropped_by: string | null
          exported_at: string
          file_bytes: number | null
          hash_conteudo: string
          id: string
          lost_at: string | null
          lost_by: string | null
          lost_reason: string | null
          max_key: string | null
          min_key: string | null
          month: string
          nas_attested_at: string | null
          nas_reported_at: string | null
          nas_unreadable_at: string | null
          nas_withdrawn_at: string | null
          nas_withdrawn_reason: string | null
          origem: string
          parts: number
          purge_ref: string | null
          purged_at: string | null
          purged_by: string | null
          received_at: string | null
          received_control_sum: number | null
          received_row_count: number | null
          received_sha256: string | null
          redo_reason: string | null
          row_count: number
          schema_fp: string
          sha256_bytes: string | null
          site_id: string
          superseded_at: string | null
          table_name: string
          version: number
        }
        Insert: {
          absent_first_at?: string | null
          absent_last_at?: string | null
          channel_ref: string
          class: string
          control_sum?: number | null
          csv_sha256?: string | null
          dropped_at?: string | null
          dropped_by?: string | null
          exported_at?: string
          file_bytes?: number | null
          hash_conteudo: string
          id?: string
          lost_at?: string | null
          lost_by?: string | null
          lost_reason?: string | null
          max_key?: string | null
          min_key?: string | null
          month: string
          nas_attested_at?: string | null
          nas_reported_at?: string | null
          nas_unreadable_at?: string | null
          nas_withdrawn_at?: string | null
          nas_withdrawn_reason?: string | null
          origem?: string
          parts?: number
          purge_ref?: string | null
          purged_at?: string | null
          purged_by?: string | null
          received_at?: string | null
          received_control_sum?: number | null
          received_row_count?: number | null
          received_sha256?: string | null
          redo_reason?: string | null
          row_count: number
          schema_fp: string
          sha256_bytes?: string | null
          site_id: string
          superseded_at?: string | null
          table_name: string
          version: number
        }
        Update: {
          absent_first_at?: string | null
          absent_last_at?: string | null
          channel_ref?: string
          class?: string
          control_sum?: number | null
          csv_sha256?: string | null
          dropped_at?: string | null
          dropped_by?: string | null
          exported_at?: string
          file_bytes?: number | null
          hash_conteudo?: string
          id?: string
          lost_at?: string | null
          lost_by?: string | null
          lost_reason?: string | null
          max_key?: string | null
          min_key?: string | null
          month?: string
          nas_attested_at?: string | null
          nas_reported_at?: string | null
          nas_unreadable_at?: string | null
          nas_withdrawn_at?: string | null
          nas_withdrawn_reason?: string | null
          origem?: string
          parts?: number
          purge_ref?: string | null
          purged_at?: string | null
          purged_by?: string | null
          received_at?: string | null
          received_control_sum?: number | null
          received_row_count?: number | null
          received_sha256?: string | null
          redo_reason?: string | null
          row_count?: number
          schema_fp?: string
          sha256_bytes?: string | null
          site_id?: string
          superseded_at?: string | null
          table_name?: string
          version?: number
        }
        Relationships: []
      }
      obs_archive_video_policy: {
        Row: {
          h_meses: number
          released: boolean
          site_id: string
          teto_auto_fracao: number
          teto_auto_minimo: number
          teto_unidade: number
          updated_at: string
        }
        Insert: {
          h_meses?: number
          released?: boolean
          site_id: string
          teto_auto_fracao?: number
          teto_auto_minimo?: number
          teto_unidade?: number
          updated_at?: string
        }
        Update: {
          h_meses?: number
          released?: boolean
          site_id?: string
          teto_auto_fracao?: number
          teto_auto_minimo?: number
          teto_unidade?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "obs_archive_video_policy_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: true
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      obs_db_size_daily: {
        Row: {
          competitor_bytes: number
          day: string
          db_bytes: number
          measured_at: string
          own_bytes: number
          top_relations: Json
        }
        Insert: {
          competitor_bytes: number
          day: string
          db_bytes: number
          measured_at?: string
          own_bytes: number
          top_relations?: Json
        }
        Update: {
          competitor_bytes?: number
          day?: string
          db_bytes?: number
          measured_at?: string
          own_bytes?: number
          top_relations?: Json
        }
        Relationships: []
      }
      obs_partition_conversions: {
        Row: {
          converted_at: string
          old_table: string
          partition_column: string
          rows_copied: number
          signature: Json | null
          table_name: string
          views_sum: number
        }
        Insert: {
          converted_at?: string
          old_table: string
          partition_column: string
          rows_copied: number
          signature?: Json | null
          table_name: string
          views_sum: number
        }
        Update: {
          converted_at?: string
          old_table?: string
          partition_column?: string
          rows_copied?: number
          signature?: Json | null
          table_name?: string
          views_sum?: number
        }
        Relationships: []
      }
      obs_unarchived_deletions: {
        Row: {
          blob_urls_pending: string[]
          channel_name: string
          channel_ref: string
          deleted_at: string
          deleted_by: string
          id: number
          reason: string
          rows_deleted: Json
          site_id: string
          youtube_channel_id: string
          youtube_video_ids: string[]
        }
        Insert: {
          blob_urls_pending?: string[]
          channel_name: string
          channel_ref: string
          deleted_at: string
          deleted_by: string
          id?: never
          reason: string
          rows_deleted: Json
          site_id: string
          youtube_channel_id: string
          youtube_video_ids?: string[]
        }
        Update: {
          blob_urls_pending?: string[]
          channel_name?: string
          channel_ref?: string
          deleted_at?: string
          deleted_by?: string
          id?: never
          reason?: string
          rows_deleted?: Json
          site_id?: string
          youtube_channel_id?: string
          youtube_video_ids?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "obs_unarchived_deletions_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      ops_alert_state: {
        Row: {
          key: string
          last_at: string
        }
        Insert: {
          key: string
          last_at: string
        }
        Update: {
          key?: string
          last_at?: string
        }
        Relationships: []
      }
      optimization_cycles: {
        Row: {
          ab_test_id: string | null
          cooldown_until: string | null
          created_at: string
          cycle_number: number
          diagnosed_at: string | null
          diagnosis_summary: string | null
          flagged_at: string | null
          id: string
          monitoring_day14_at: string | null
          monitoring_day14_result: Json | null
          monitoring_day30_at: string | null
          monitoring_day30_result: Json | null
          monitoring_day7_at: string | null
          monitoring_day7_result: Json | null
          resolved_at: string | null
          resolved_reason: string | null
          site_id: string
          state: string
          test_completed_at: string | null
          test_suggested_at: string | null
          test_suggestion: Json | null
          test_winner_applied_at: string | null
          testing_started_at: string | null
          updated_at: string
          youtube_video_id: string
        }
        Insert: {
          ab_test_id?: string | null
          cooldown_until?: string | null
          created_at?: string
          cycle_number?: number
          diagnosed_at?: string | null
          diagnosis_summary?: string | null
          flagged_at?: string | null
          id?: string
          monitoring_day14_at?: string | null
          monitoring_day14_result?: Json | null
          monitoring_day30_at?: string | null
          monitoring_day30_result?: Json | null
          monitoring_day7_at?: string | null
          monitoring_day7_result?: Json | null
          resolved_at?: string | null
          resolved_reason?: string | null
          site_id: string
          state?: string
          test_completed_at?: string | null
          test_suggested_at?: string | null
          test_suggestion?: Json | null
          test_winner_applied_at?: string | null
          testing_started_at?: string | null
          updated_at?: string
          youtube_video_id: string
        }
        Update: {
          ab_test_id?: string | null
          cooldown_until?: string | null
          created_at?: string
          cycle_number?: number
          diagnosed_at?: string | null
          diagnosis_summary?: string | null
          flagged_at?: string | null
          id?: string
          monitoring_day14_at?: string | null
          monitoring_day14_result?: Json | null
          monitoring_day30_at?: string | null
          monitoring_day30_result?: Json | null
          monitoring_day7_at?: string | null
          monitoring_day7_result?: Json | null
          resolved_at?: string | null
          resolved_reason?: string | null
          site_id?: string
          state?: string
          test_completed_at?: string | null
          test_suggested_at?: string | null
          test_suggestion?: Json | null
          test_winner_applied_at?: string | null
          testing_started_at?: string | null
          updated_at?: string
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "optimization_cycles_ab_test_id_fkey"
            columns: ["ab_test_id"]
            isOneToOne: false
            referencedRelation: "ab_tests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "optimization_cycles_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "optimization_cycles_youtube_video_id_fkey"
            columns: ["youtube_video_id"]
            isOneToOne: false
            referencedRelation: "youtube_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_members: {
        Row: {
          created_at: string
          id: string
          org_id: string
          role: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          org_id: string
          role: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          org_id?: string
          role?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_members_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          adsense_connected_at: string | null
          adsense_last_sync_at: string | null
          adsense_publisher_id: string | null
          adsense_refresh_token_enc: string | null
          adsense_sync_status: string
          created_at: string
          id: string
          name: string
          parent_org_id: string | null
          slug: string
          updated_at: string
        }
        Insert: {
          adsense_connected_at?: string | null
          adsense_last_sync_at?: string | null
          adsense_publisher_id?: string | null
          adsense_refresh_token_enc?: string | null
          adsense_sync_status?: string
          created_at?: string
          id?: string
          name: string
          parent_org_id?: string | null
          slug: string
          updated_at?: string
        }
        Update: {
          adsense_connected_at?: string | null
          adsense_last_sync_at?: string | null
          adsense_publisher_id?: string | null
          adsense_refresh_token_enc?: string | null
          adsense_sync_status?: string
          created_at?: string
          id?: string
          name?: string
          parent_org_id?: string | null
          slug?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organizations_parent_org_id_fkey"
            columns: ["parent_org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      page_content: {
        Row: {
          content: Json
          id: string
          locale: string
          page: string
          site_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          content?: Json
          id?: string
          locale: string
          page: string
          site_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          content?: Json
          id?: string
          locale?: string
          page?: string
          site_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "page_content_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      password_reset_attempts: {
        Row: {
          attempted_at: string
          email: string
          id: string
          ip: unknown
        }
        Insert: {
          attempted_at?: string
          email: string
          id?: string
          ip?: unknown
        }
        Update: {
          attempted_at?: string
          email?: string
          id?: string
          ip?: unknown
        }
        Relationships: []
      }
      pipeline_api_keys: {
        Row: {
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          key_hash: string
          last_used_at: string | null
          name: string
          permissions: string[]
          revoked_at: string | null
          site_id: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          key_hash: string
          last_used_at?: string | null
          name: string
          permissions?: string[]
          revoked_at?: string | null
          site_id: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          key_hash?: string
          last_used_at?: string | null
          name?: string
          permissions?: string[]
          revoked_at?: string | null
          site_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pipeline_api_keys_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      pipeline_dependencies: {
        Row: {
          blocked_id: string
          blocker_id: string
          dependency_type: string
        }
        Insert: {
          blocked_id: string
          blocker_id: string
          dependency_type?: string
        }
        Update: {
          blocked_id?: string
          blocker_id?: string
          dependency_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "pipeline_dependencies_blocked_id_fkey"
            columns: ["blocked_id"]
            isOneToOne: false
            referencedRelation: "content_pipeline"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pipeline_dependencies_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "content_pipeline"
            referencedColumns: ["id"]
          },
        ]
      }
      pipeline_workflows: {
        Row: {
          format: string
          label_en: string
          label_pt: string
          position: number
          stage: string
        }
        Insert: {
          format: string
          label_en: string
          label_pt: string
          position: number
          stage: string
        }
        Update: {
          format?: string
          label_en?: string
          label_pt?: string
          position?: number
          stage?: string
        }
        Relationships: []
      }
      playlist_edges: {
        Row: {
          created_at: string
          edge_type: string
          id: string
          label: string | null
          playlist_id: string
          source_item_id: string
          target_item_id: string
        }
        Insert: {
          created_at?: string
          edge_type?: string
          id?: string
          label?: string | null
          playlist_id: string
          source_item_id: string
          target_item_id: string
        }
        Update: {
          created_at?: string
          edge_type?: string
          id?: string
          label?: string | null
          playlist_id?: string
          source_item_id?: string
          target_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "playlist_edges_playlist_id_fkey"
            columns: ["playlist_id"]
            isOneToOne: false
            referencedRelation: "playlists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "playlist_edges_source_item_id_fkey"
            columns: ["source_item_id"]
            isOneToOne: false
            referencedRelation: "playlist_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "playlist_edges_target_item_id_fkey"
            columns: ["target_item_id"]
            isOneToOne: false
            referencedRelation: "playlist_items"
            referencedColumns: ["id"]
          },
        ]
      }
      playlist_items: {
        Row: {
          blog_post_id: string | null
          created_at: string
          id: string
          newsletter_edition_id: string | null
          pipeline_id: string | null
          playlist_id: string
          position_x: number
          position_y: number
          sort_order: number
        }
        Insert: {
          blog_post_id?: string | null
          created_at?: string
          id?: string
          newsletter_edition_id?: string | null
          pipeline_id?: string | null
          playlist_id: string
          position_x?: number
          position_y?: number
          sort_order?: number
        }
        Update: {
          blog_post_id?: string | null
          created_at?: string
          id?: string
          newsletter_edition_id?: string | null
          pipeline_id?: string | null
          playlist_id?: string
          position_x?: number
          position_y?: number
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "playlist_items_blog_post_id_fkey"
            columns: ["blog_post_id"]
            isOneToOne: false
            referencedRelation: "blog_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "playlist_items_newsletter_edition_id_fkey"
            columns: ["newsletter_edition_id"]
            isOneToOne: false
            referencedRelation: "newsletter_editions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "playlist_items_pipeline_id_fkey"
            columns: ["pipeline_id"]
            isOneToOne: false
            referencedRelation: "content_pipeline"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "playlist_items_playlist_id_fkey"
            columns: ["playlist_id"]
            isOneToOne: false
            referencedRelation: "playlists"
            referencedColumns: ["id"]
          },
        ]
      }
      playlist_snapshots: {
        Row: {
          content_hash: string
          created_at: string
          created_by: string | null
          expires_at: string | null
          graph_data: Json
          id: string
          label: string | null
          playlist_id: string
          site_id: string
          stats: Json
          type: string
        }
        Insert: {
          content_hash: string
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          graph_data: Json
          id?: string
          label?: string | null
          playlist_id: string
          site_id: string
          stats?: Json
          type: string
        }
        Update: {
          content_hash?: string
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          graph_data?: Json
          id?: string
          label?: string | null
          playlist_id?: string
          site_id?: string
          stats?: Json
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "playlist_snapshots_playlist_id_fkey"
            columns: ["playlist_id"]
            isOneToOne: false
            referencedRelation: "playlists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "playlist_snapshots_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      playlists: {
        Row: {
          category: string | null
          cover_image_url: string | null
          created_at: string
          created_by: string | null
          description_en: string | null
          description_pt: string | null
          id: string
          name_en: string
          name_pt: string
          notes: Json | null
          site_id: string
          slug: string
          status: string
          updated_at: string
          viewport_state: Json | null
        }
        Insert: {
          category?: string | null
          cover_image_url?: string | null
          created_at?: string
          created_by?: string | null
          description_en?: string | null
          description_pt?: string | null
          id?: string
          name_en?: string
          name_pt: string
          notes?: Json | null
          site_id: string
          slug: string
          status?: string
          updated_at?: string
          viewport_state?: Json | null
        }
        Update: {
          category?: string | null
          cover_image_url?: string | null
          created_at?: string
          created_by?: string | null
          description_en?: string | null
          description_pt?: string | null
          id?: string
          name_en?: string
          name_pt?: string
          notes?: Json | null
          site_id?: string
          slug?: string
          status?: string
          updated_at?: string
          viewport_state?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "playlists_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      post_hashtags: {
        Row: {
          hashtag_id: string
          post_id: string
        }
        Insert: {
          hashtag_id: string
          post_id: string
        }
        Update: {
          hashtag_id?: string
          post_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_hashtags_hashtag_id_fkey"
            columns: ["hashtag_id"]
            isOneToOne: false
            referencedRelation: "hashtags"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_hashtags_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "blog_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      post_metrics: {
        Row: {
          comments: number
          created_at: string | null
          data: Json
          delivery_id: string | null
          fetched_at: string
          id: string
          impressions: number | null
          likes: number
          link_clicks: number | null
          platform: string
          polled_at: string | null
          post_id: string
          provider: string | null
          raw: Json | null
          reach: number | null
          shares: number
          slide_index: number | null
        }
        Insert: {
          comments?: number
          created_at?: string | null
          data: Json
          delivery_id?: string | null
          fetched_at: string
          id?: string
          impressions?: number | null
          likes?: number
          link_clicks?: number | null
          platform: string
          polled_at?: string | null
          post_id: string
          provider?: string | null
          raw?: Json | null
          reach?: number | null
          shares?: number
          slide_index?: number | null
        }
        Update: {
          comments?: number
          created_at?: string | null
          data?: Json
          delivery_id?: string | null
          fetched_at?: string
          id?: string
          impressions?: number | null
          likes?: number
          link_clicks?: number | null
          platform?: string
          polled_at?: string | null
          post_id?: string
          provider?: string | null
          raw?: Json | null
          reach?: number | null
          shares?: number
          slide_index?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "post_metrics_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "social_deliveries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_metrics_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "social_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          device_label: string | null
          endpoint: string
          failure_count: number
          id: string
          p256dh: string
          site_id: string
          user_id: string
        }
        Insert: {
          auth: string
          created_at?: string
          device_label?: string | null
          endpoint: string
          failure_count?: number
          id?: string
          p256dh: string
          site_id: string
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          device_label?: string | null
          endpoint?: string
          failure_count?: number
          id?: string
          p256dh?: string
          site_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      reference_content: {
        Row: {
          content_compact: Json
          content_md: string | null
          created_at: string
          id: string
          key: string
          ref_group: string
          site_id: string
          sort_order: number
          title: string | null
          updated_at: string
          version: number
        }
        Insert: {
          content_compact?: Json
          content_md?: string | null
          created_at?: string
          id?: string
          key: string
          ref_group?: string
          site_id: string
          sort_order?: number
          title?: string | null
          updated_at?: string
          version?: number
        }
        Update: {
          content_compact?: Json
          content_md?: string | null
          created_at?: string
          id?: string
          key?: string
          ref_group?: string
          site_id?: string
          sort_order?: number
          title?: string | null
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "reference_content_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      research_decision_sources: {
        Row: {
          created_at: string
          decision_id: string
          id: string
          note: string | null
          research_id: string
        }
        Insert: {
          created_at?: string
          decision_id: string
          id?: string
          note?: string | null
          research_id: string
        }
        Update: {
          created_at?: string
          decision_id?: string
          id?: string
          note?: string | null
          research_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "research_decision_sources_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "research_decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_decision_sources_research_id_fkey"
            columns: ["research_id"]
            isOneToOne: false
            referencedRelation: "research_items"
            referencedColumns: ["id"]
          },
        ]
      }
      research_decisions: {
        Row: {
          consequences: Json
          context: string | null
          created_at: string
          date_label: string | null
          drives: Json
          history: Json
          horizon: string
          id: string
          metric: string | null
          rationale: string | null
          revisit: string | null
          site_id: string
          status: string
          theme_id: string | null
          title: string
          updated_at: string
        }
        Insert: {
          consequences?: Json
          context?: string | null
          created_at?: string
          date_label?: string | null
          drives?: Json
          history?: Json
          horizon?: string
          id?: string
          metric?: string | null
          rationale?: string | null
          revisit?: string | null
          site_id: string
          status?: string
          theme_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          consequences?: Json
          context?: string | null
          created_at?: string
          date_label?: string | null
          drives?: Json
          history?: Json
          horizon?: string
          id?: string
          metric?: string | null
          rationale?: string | null
          revisit?: string | null
          site_id?: string
          status?: string
          theme_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "research_decisions_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_decisions_theme_id_fk"
            columns: ["theme_id", "site_id"]
            isOneToOne: false
            referencedRelation: "research_themes"
            referencedColumns: ["id", "site_id"]
          },
        ]
      }
      research_foco_sources: {
        Row: {
          created_at: string
          foco_id: string
          item_id: string
          note: string | null
        }
        Insert: {
          created_at?: string
          foco_id: string
          item_id: string
          note?: string | null
        }
        Update: {
          created_at?: string
          foco_id?: string
          item_id?: string
          note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "research_foco_sources_foco_id_fkey"
            columns: ["foco_id"]
            isOneToOne: false
            referencedRelation: "research_focos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_foco_sources_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "research_items"
            referencedColumns: ["id"]
          },
        ]
      }
      research_foco_themes: {
        Row: {
          created_at: string
          foco_id: string
          site_id: string
          theme_id: string
        }
        Insert: {
          created_at?: string
          foco_id: string
          site_id: string
          theme_id: string
        }
        Update: {
          created_at?: string
          foco_id?: string
          site_id?: string
          theme_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "research_foco_themes_foco_id_fkey"
            columns: ["foco_id"]
            isOneToOne: false
            referencedRelation: "research_focos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_foco_themes_theme_id_site_id_fkey"
            columns: ["theme_id", "site_id"]
            isOneToOne: false
            referencedRelation: "research_themes"
            referencedColumns: ["id", "site_id"]
          },
        ]
      }
      research_focos: {
        Row: {
          active: boolean
          author: string
          created_at: string
          description: string | null
          ended_at: string | null
          horizon: string
          id: string
          metric: string | null
          rationale: string | null
          site_id: string
          started_at: string | null
          state: string
          title: string
          updated_at: string
          window_label: string | null
        }
        Insert: {
          active?: boolean
          author?: string
          created_at?: string
          description?: string | null
          ended_at?: string | null
          horizon?: string
          id?: string
          metric?: string | null
          rationale?: string | null
          site_id: string
          started_at?: string | null
          state?: string
          title: string
          updated_at?: string
          window_label?: string | null
        }
        Update: {
          active?: boolean
          author?: string
          created_at?: string
          description?: string | null
          ended_at?: string | null
          horizon?: string
          id?: string
          metric?: string | null
          rationale?: string | null
          site_id?: string
          started_at?: string | null
          state?: string
          title?: string
          updated_at?: string
          window_label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "research_focos_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      research_items: {
        Row: {
          content_html: string | null
          content_json: Json | null
          content_md: string | null
          created_at: string
          id: string
          pinned: boolean
          read_min: number
          search_vector: unknown
          site_id: string
          source: string
          sources: Json
          status: string
          summary: string | null
          takeaways: Json
          theme_id: string
          title: string
          topic_id: string | null
          updated_at: string
          version: number
          word_count: number
        }
        Insert: {
          content_html?: string | null
          content_json?: Json | null
          content_md?: string | null
          created_at?: string
          id?: string
          pinned?: boolean
          read_min?: number
          search_vector?: unknown
          site_id: string
          source?: string
          sources?: Json
          status?: string
          summary?: string | null
          takeaways?: Json
          theme_id: string
          title: string
          topic_id?: string | null
          updated_at?: string
          version?: number
          word_count?: number
        }
        Update: {
          content_html?: string | null
          content_json?: Json | null
          content_md?: string | null
          created_at?: string
          id?: string
          pinned?: boolean
          read_min?: number
          search_vector?: unknown
          site_id?: string
          source?: string
          sources?: Json
          status?: string
          summary?: string | null
          takeaways?: Json
          theme_id?: string
          title?: string
          topic_id?: string | null
          updated_at?: string
          version?: number
          word_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "research_items_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_items_theme_id_fk"
            columns: ["theme_id", "site_id"]
            isOneToOne: false
            referencedRelation: "research_themes"
            referencedColumns: ["id", "site_id"]
          },
          {
            foreignKeyName: "research_items_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "research_topics"
            referencedColumns: ["id"]
          },
        ]
      }
      research_links: {
        Row: {
          created_at: string
          id: string
          note: string | null
          pipeline_item_id: string
          research_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          note?: string | null
          pipeline_item_id: string
          research_id: string
        }
        Update: {
          created_at?: string
          id?: string
          note?: string | null
          pipeline_item_id?: string
          research_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "research_links_pipeline_item_id_fkey"
            columns: ["pipeline_item_id"]
            isOneToOne: false
            referencedRelation: "content_pipeline"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_links_research_id_fkey"
            columns: ["research_id"]
            isOneToOne: false
            referencedRelation: "research_items"
            referencedColumns: ["id"]
          },
        ]
      }
      research_themes: {
        Row: {
          color: string
          created_at: string
          icon: string
          id: string
          label: string
          short: string
          site_id: string
          sort_order: number
        }
        Insert: {
          color?: string
          created_at?: string
          icon?: string
          id: string
          label: string
          short: string
          site_id: string
          sort_order?: number
        }
        Update: {
          color?: string
          created_at?: string
          icon?: string
          id?: string
          label?: string
          short?: string
          site_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "research_themes_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      research_topics: {
        Row: {
          color: string
          created_at: string
          depth: number
          icon: string
          id: string
          name: string
          parent_id: string | null
          path: string
          site_id: string
          slug: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          color?: string
          created_at?: string
          depth?: number
          icon?: string
          id?: string
          name: string
          parent_id?: string | null
          path: string
          site_id: string
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          color?: string
          created_at?: string
          depth?: number
          icon?: string
          id?: string
          name?: string
          parent_id?: string | null
          path?: string
          site_id?: string
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "research_topics_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "research_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "research_topics_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      sent_emails: {
        Row: {
          delivered_at: string | null
          error: string | null
          id: string
          metadata: Json | null
          provider: Database["public"]["Enums"]["email_provider"]
          provider_message_id: string | null
          sent_at: string
          site_id: string
          status: string
          subject: string
          template_name: string
          to_email: string
        }
        Insert: {
          delivered_at?: string | null
          error?: string | null
          id?: string
          metadata?: Json | null
          provider: Database["public"]["Enums"]["email_provider"]
          provider_message_id?: string | null
          sent_at?: string
          site_id: string
          status: string
          subject: string
          template_name: string
          to_email: string
        }
        Update: {
          delivered_at?: string | null
          error?: string | null
          id?: string
          metadata?: Json | null
          provider?: Database["public"]["Enums"]["email_provider"]
          provider_message_id?: string | null
          sent_at?: string
          site_id?: string
          status?: string
          subject?: string
          template_name?: string
          to_email?: string
        }
        Relationships: [
          {
            foreignKeyName: "sent_emails_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      site_memberships: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          role: string
          site_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          role: string
          site_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          role?: string
          site_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "site_memberships_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      site_private_viewers: {
        Row: {
          granted_at: string
          granted_by: string | null
          revoked_at: string | null
          revoked_by: string | null
          site_id: string
          user_id: string
        }
        Insert: {
          granted_at?: string
          granted_by?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          site_id: string
          user_id: string
        }
        Update: {
          granted_at?: string
          granted_by?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          site_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "site_private_viewers_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      sites: {
        Row: {
          cms_enabled: boolean
          contact_notification_email: string | null
          created_at: string
          default_locale: string
          domains: string[]
          id: string
          identity_type: string
          linktree_config: Json | null
          logo_url: string | null
          name: string
          org_id: string
          primary_color: string | null
          primary_domain: string
          seo_default_og_image: string | null
          settings: Json | null
          short_domain: string | null
          slug: string
          social_defaults: Json | null
          supported_locales: string[]
          timezone: string
          twitter_handle: string | null
          updated_at: string
        }
        Insert: {
          cms_enabled?: boolean
          contact_notification_email?: string | null
          created_at?: string
          default_locale?: string
          domains?: string[]
          id?: string
          identity_type?: string
          linktree_config?: Json | null
          logo_url?: string | null
          name: string
          org_id: string
          primary_color?: string | null
          primary_domain: string
          seo_default_og_image?: string | null
          settings?: Json | null
          short_domain?: string | null
          slug: string
          social_defaults?: Json | null
          supported_locales?: string[]
          timezone?: string
          twitter_handle?: string | null
          updated_at?: string
        }
        Update: {
          cms_enabled?: boolean
          contact_notification_email?: string | null
          created_at?: string
          default_locale?: string
          domains?: string[]
          id?: string
          identity_type?: string
          linktree_config?: Json | null
          logo_url?: string | null
          name?: string
          org_id?: string
          primary_color?: string | null
          primary_domain?: string
          seo_default_og_image?: string | null
          settings?: Json | null
          short_domain?: string | null
          slug?: string
          social_defaults?: Json | null
          supported_locales?: string[]
          timezone?: string
          twitter_handle?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sites_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      social_connections: {
        Row: {
          access_token_enc: string
          account_id: string
          account_name: string | null
          account_type: string | null
          bluesky_access_jwt_enc: string | null
          bluesky_did: string | null
          bluesky_jwt_expires_at: string | null
          bluesky_refresh_jwt_enc: string | null
          circuit_open_until: string | null
          connected_at: string | null
          id: string
          metadata: Json | null
          page_token_enc: string | null
          provider: string
          rate_window_count: number | null
          rate_window_start: string | null
          refresh_token_enc: string | null
          revoked_at: string | null
          scopes: string[] | null
          site_id: string
          token_expires_at: string | null
          updated_at: string | null
        }
        Insert: {
          access_token_enc: string
          account_id: string
          account_name?: string | null
          account_type?: string | null
          bluesky_access_jwt_enc?: string | null
          bluesky_did?: string | null
          bluesky_jwt_expires_at?: string | null
          bluesky_refresh_jwt_enc?: string | null
          circuit_open_until?: string | null
          connected_at?: string | null
          id?: string
          metadata?: Json | null
          page_token_enc?: string | null
          provider: string
          rate_window_count?: number | null
          rate_window_start?: string | null
          refresh_token_enc?: string | null
          revoked_at?: string | null
          scopes?: string[] | null
          site_id: string
          token_expires_at?: string | null
          updated_at?: string | null
        }
        Update: {
          access_token_enc?: string
          account_id?: string
          account_name?: string | null
          account_type?: string | null
          bluesky_access_jwt_enc?: string | null
          bluesky_did?: string | null
          bluesky_jwt_expires_at?: string | null
          bluesky_refresh_jwt_enc?: string | null
          circuit_open_until?: string | null
          connected_at?: string | null
          id?: string
          metadata?: Json | null
          page_token_enc?: string | null
          provider?: string
          rate_window_count?: number | null
          rate_window_start?: string | null
          refresh_token_enc?: string | null
          revoked_at?: string | null
          scopes?: string[] | null
          site_id?: string
          token_expires_at?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "social_connections_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      social_deliveries: {
        Row: {
          attempt: number | null
          connection_id: string
          content_override: Json | null
          created_at: string | null
          error_type: string | null
          format: string | null
          id: string
          last_error: string | null
          max_attempts: number | null
          platform_post_id: string | null
          platform_url: string | null
          post_id: string
          provider: string
          published_at: string | null
          status: string
          template_config: Json | null
        }
        Insert: {
          attempt?: number | null
          connection_id: string
          content_override?: Json | null
          created_at?: string | null
          error_type?: string | null
          format?: string | null
          id?: string
          last_error?: string | null
          max_attempts?: number | null
          platform_post_id?: string | null
          platform_url?: string | null
          post_id: string
          provider: string
          published_at?: string | null
          status?: string
          template_config?: Json | null
        }
        Update: {
          attempt?: number | null
          connection_id?: string
          content_override?: Json | null
          created_at?: string | null
          error_type?: string | null
          format?: string | null
          id?: string
          last_error?: string | null
          max_attempts?: number | null
          platform_post_id?: string | null
          platform_url?: string | null
          post_id?: string
          provider?: string
          published_at?: string | null
          status?: string
          template_config?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "social_deliveries_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "social_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_deliveries_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "social_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      social_posts: {
        Row: {
          caption_overrides: Json | null
          caption_template: string | null
          content: Json
          created_at: string | null
          created_by: string | null
          graduated_at: string | null
          id: string
          idempotency_key: string | null
          link_in_bio_updated: boolean | null
          origin: string
          pipeline_snapshot: Json | null
          pipeline_steps: Json
          published_at: string | null
          queue_position: number | null
          scheduled_at: string | null
          short_link_id: string | null
          site_id: string
          source_content_id: string | null
          source_content_type: string | null
          source_locale: string | null
          source_pipeline_id: string | null
          status: string
          story_slides: Json | null
          template_id: string | null
          type: string
          updated_at: string | null
          user_timezone: string
        }
        Insert: {
          caption_overrides?: Json | null
          caption_template?: string | null
          content: Json
          created_at?: string | null
          created_by?: string | null
          graduated_at?: string | null
          id?: string
          idempotency_key?: string | null
          link_in_bio_updated?: boolean | null
          origin?: string
          pipeline_snapshot?: Json | null
          pipeline_steps?: Json
          published_at?: string | null
          queue_position?: number | null
          scheduled_at?: string | null
          short_link_id?: string | null
          site_id: string
          source_content_id?: string | null
          source_content_type?: string | null
          source_locale?: string | null
          source_pipeline_id?: string | null
          status?: string
          story_slides?: Json | null
          template_id?: string | null
          type: string
          updated_at?: string | null
          user_timezone?: string
        }
        Update: {
          caption_overrides?: Json | null
          caption_template?: string | null
          content?: Json
          created_at?: string | null
          created_by?: string | null
          graduated_at?: string | null
          id?: string
          idempotency_key?: string | null
          link_in_bio_updated?: boolean | null
          origin?: string
          pipeline_snapshot?: Json | null
          pipeline_steps?: Json
          published_at?: string | null
          queue_position?: number | null
          scheduled_at?: string | null
          short_link_id?: string | null
          site_id?: string
          source_content_id?: string | null
          source_content_type?: string | null
          source_locale?: string | null
          source_pipeline_id?: string | null
          status?: string
          story_slides?: Json | null
          template_id?: string | null
          type?: string
          updated_at?: string | null
          user_timezone?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_social_posts_template"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "social_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_posts_short_link_id_fkey"
            columns: ["short_link_id"]
            isOneToOne: false
            referencedRelation: "link_summary_v2"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_posts_short_link_id_fkey"
            columns: ["short_link_id"]
            isOneToOne: false
            referencedRelation: "tracked_links"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_posts_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_posts_source_pipeline_id_fkey"
            columns: ["source_pipeline_id"]
            isOneToOne: false
            referencedRelation: "content_pipeline"
            referencedColumns: ["id"]
          },
        ]
      }
      social_templates: {
        Row: {
          aspect_ratio: string
          composition: Json
          content_type: string | null
          created_at: string | null
          id: string
          is_default: boolean | null
          name: string
          site_id: string | null
          slides: Json | null
          slug: string | null
          thumbnail_url: string | null
          updated_at: string | null
        }
        Insert: {
          aspect_ratio: string
          composition: Json
          content_type?: string | null
          created_at?: string | null
          id?: string
          is_default?: boolean | null
          name: string
          site_id?: string | null
          slides?: Json | null
          slug?: string | null
          thumbnail_url?: string | null
          updated_at?: string | null
        }
        Update: {
          aspect_ratio?: string
          composition?: Json
          content_type?: string | null
          created_at?: string | null
          id?: string
          is_default?: boolean | null
          name?: string
          site_id?: string | null
          slides?: Json | null
          slug?: string | null
          thumbnail_url?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "social_templates_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      telegram_connection_tokens: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          site_id: string
          token: string
          used_at: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          expires_at: string
          id?: string
          site_id: string
          token: string
          used_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          site_id?: string
          token?: string
          used_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "telegram_connection_tokens_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      thumbnail_library: {
        Row: {
          blob_url: string
          created_at: string | null
          ctr_at_win: number | null
          id: string
          lift_at_win: number | null
          site_id: string
          source_test_id: string | null
          source_type: string
          source_variant_id: string | null
          tags: string[] | null
          title: string | null
          video_title: string | null
          youtube_video_id: string | null
        }
        Insert: {
          blob_url: string
          created_at?: string | null
          ctr_at_win?: number | null
          id?: string
          lift_at_win?: number | null
          site_id: string
          source_test_id?: string | null
          source_type?: string
          source_variant_id?: string | null
          tags?: string[] | null
          title?: string | null
          video_title?: string | null
          youtube_video_id?: string | null
        }
        Update: {
          blob_url?: string
          created_at?: string | null
          ctr_at_win?: number | null
          id?: string
          lift_at_win?: number | null
          site_id?: string
          source_test_id?: string | null
          source_type?: string
          source_variant_id?: string | null
          tags?: string[] | null
          title?: string | null
          video_title?: string | null
          youtube_video_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "thumbnail_library_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "thumbnail_library_source_test_id_fkey"
            columns: ["source_test_id"]
            isOneToOne: false
            referencedRelation: "ab_tests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "thumbnail_library_source_variant_id_fkey"
            columns: ["source_variant_id"]
            isOneToOne: false
            referencedRelation: "ab_test_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      thumbnail_longevity: {
        Row: {
          change_percent: number | null
          checked_at: string | null
          checkpoint_days: number
          ctr_at_checkpoint: number | null
          ctr_at_win: number | null
          id: string
          library_id: string
          status: string
        }
        Insert: {
          change_percent?: number | null
          checked_at?: string | null
          checkpoint_days: number
          ctr_at_checkpoint?: number | null
          ctr_at_win?: number | null
          id?: string
          library_id: string
          status: string
        }
        Update: {
          change_percent?: number | null
          checked_at?: string | null
          checkpoint_days?: number
          ctr_at_checkpoint?: number | null
          ctr_at_win?: number | null
          id?: string
          library_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "thumbnail_longevity_library_id_fkey"
            columns: ["library_id"]
            isOneToOne: false
            referencedRelation: "thumbnail_library"
            referencedColumns: ["id"]
          },
        ]
      }
      tracked_links: {
        Row: {
          _utm_backup: Json | null
          activates_at: string | null
          active: boolean
          click_limit: number | null
          code: string
          created_at: string
          created_by: string | null
          custom_params: Json | null
          deleted_at: string | null
          destination_url: string
          expired_url: string | null
          expires_at: string | null
          has_qr: boolean
          health_checked_at: string | null
          health_status: string
          id: string
          is_internal: boolean
          last_clicked_at: string | null
          launched_at: string | null
          pass_click_ids: boolean
          password_hash: string | null
          qr_card_composition: Json | null
          qr_config: Json | null
          qr_storage_path: string | null
          redirect_type: number
          site_id: string
          slug: string | null
          source_id: string | null
          source_type: Database["public"]["Enums"]["link_source_type"]
          tags: string[]
          title: string | null
          total_clicks: number
          unique_visitors: number
          updated_at: string
          utm_campaign: string | null
          utm_content: string | null
          utm_id: string | null
          utm_medium: string | null
          utm_source: string | null
          utm_term: string | null
        }
        Insert: {
          _utm_backup?: Json | null
          activates_at?: string | null
          active?: boolean
          click_limit?: number | null
          code: string
          created_at?: string
          created_by?: string | null
          custom_params?: Json | null
          deleted_at?: string | null
          destination_url: string
          expired_url?: string | null
          expires_at?: string | null
          has_qr?: boolean
          health_checked_at?: string | null
          health_status?: string
          id?: string
          is_internal?: boolean
          last_clicked_at?: string | null
          launched_at?: string | null
          pass_click_ids?: boolean
          password_hash?: string | null
          qr_card_composition?: Json | null
          qr_config?: Json | null
          qr_storage_path?: string | null
          redirect_type?: number
          site_id: string
          slug?: string | null
          source_id?: string | null
          source_type?: Database["public"]["Enums"]["link_source_type"]
          tags?: string[]
          title?: string | null
          total_clicks?: number
          unique_visitors?: number
          updated_at?: string
          utm_campaign?: string | null
          utm_content?: string | null
          utm_id?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
        }
        Update: {
          _utm_backup?: Json | null
          activates_at?: string | null
          active?: boolean
          click_limit?: number | null
          code?: string
          created_at?: string
          created_by?: string | null
          custom_params?: Json | null
          deleted_at?: string | null
          destination_url?: string
          expired_url?: string | null
          expires_at?: string | null
          has_qr?: boolean
          health_checked_at?: string | null
          health_status?: string
          id?: string
          is_internal?: boolean
          last_clicked_at?: string | null
          launched_at?: string | null
          pass_click_ids?: boolean
          password_hash?: string | null
          qr_card_composition?: Json | null
          qr_config?: Json | null
          qr_storage_path?: string | null
          redirect_type?: number
          site_id?: string
          slug?: string | null
          source_id?: string | null
          source_type?: Database["public"]["Enums"]["link_source_type"]
          tags?: string[]
          title?: string | null
          total_clicks?: number
          unique_visitors?: number
          updated_at?: string
          utm_campaign?: string | null
          utm_content?: string | null
          utm_id?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tracked_links_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      unsubscribe_tokens: {
        Row: {
          created_at: string
          email: string
          site_id: string
          token_hash: string
          used_at: string | null
        }
        Insert: {
          created_at?: string
          email: string
          site_id: string
          token_hash: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          site_id?: string
          token_hash?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "unsubscribe_tokens_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      user_app_presence: {
        Row: {
          app_id: string
          email_hash: string
          first_seen: string
        }
        Insert: {
          app_id: string
          email_hash: string
          first_seen?: string
        }
        Update: {
          app_id?: string
          email_hash?: string
          first_seen?: string
        }
        Relationships: []
      }
      video_grade_history: {
        Row: {
          ctr: number | null
          engagement: number | null
          grade: string
          growth: number | null
          id: string
          reach: number | null
          recorded_at: string
          retention: number | null
          score: number
          site_id: string
          sub_impact: number | null
          view_count: number | null
          week_iso: string
          youtube_video_id: string
        }
        Insert: {
          ctr?: number | null
          engagement?: number | null
          grade: string
          growth?: number | null
          id?: string
          reach?: number | null
          recorded_at?: string
          retention?: number | null
          score: number
          site_id: string
          sub_impact?: number | null
          view_count?: number | null
          week_iso: string
          youtube_video_id: string
        }
        Update: {
          ctr?: number | null
          engagement?: number | null
          grade?: string
          growth?: number | null
          id?: string
          reach?: number | null
          recorded_at?: string
          retention?: number | null
          score?: number
          site_id?: string
          sub_impact?: number | null
          view_count?: number | null
          week_iso?: string
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "video_grade_history_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "video_grade_history_youtube_video_id_fkey"
            columns: ["youtube_video_id"]
            isOneToOne: false
            referencedRelation: "youtube_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      video_lugares: {
        Row: {
          chaves: string[]
          computado_em: string
          entrada_hash: string
          fonte: string
          origem: string
          semente_versao: number
          site_id: string
          video_id: string
        }
        Insert: {
          chaves: string[]
          computado_em: string
          entrada_hash: string
          fonte: string
          origem: string
          semente_versao: number
          site_id: string
          video_id: string
        }
        Update: {
          chaves?: string[]
          computado_em?: string
          entrada_hash?: string
          fonte?: string
          origem?: string
          semente_versao?: number
          site_id?: string
          video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "video_lugares_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      video_recording_status: {
        Row: {
          beat_id: string
          beat_name: string | null
          content_hash: string | null
          id: string
          lang: string
          modified_by: string | null
          pipeline_id: string
          retake_note: string | null
          site_id: string
          source: string | null
          status: string
          updated_at: string
        }
        Insert: {
          beat_id: string
          beat_name?: string | null
          content_hash?: string | null
          id?: string
          lang: string
          modified_by?: string | null
          pipeline_id: string
          retake_note?: string | null
          site_id: string
          source?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          beat_id?: string
          beat_name?: string | null
          content_hash?: string | null
          id?: string
          lang?: string
          modified_by?: string | null
          pipeline_id?: string
          retake_note?: string | null
          site_id?: string
          source?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "video_recording_status_pipeline_id_fkey"
            columns: ["pipeline_id"]
            isOneToOne: false
            referencedRelation: "content_pipeline"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "video_recording_status_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      waitlist_dsar_tokens: {
        Row: {
          created_at: string
          email: string
          site_id: string
          token_hash: string
          used_at: string | null
        }
        Insert: {
          created_at?: string
          email: string
          site_id: string
          token_hash: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          site_id?: string
          token_hash?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "waitlist_dsar_tokens_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      waitlist_signups: {
        Row: {
          anonymized_at: string | null
          consent_grant_at: string
          consent_launch_notification: boolean
          consent_text_version: string
          created_at: string
          email: string
          id: string
          ip: unknown
          locale: string | null
          site_id: string
          source_surface: string | null
          status: string
          suppressed_at: string | null
          suppression_reason: string | null
          user_agent: string | null
          waitlist_id: string
        }
        Insert: {
          anonymized_at?: string | null
          consent_grant_at?: string
          consent_launch_notification: boolean
          consent_text_version: string
          created_at?: string
          email: string
          id?: string
          ip?: unknown
          locale?: string | null
          site_id: string
          source_surface?: string | null
          status?: string
          suppressed_at?: string | null
          suppression_reason?: string | null
          user_agent?: string | null
          waitlist_id: string
        }
        Update: {
          anonymized_at?: string | null
          consent_grant_at?: string
          consent_launch_notification?: boolean
          consent_text_version?: string
          created_at?: string
          email?: string
          id?: string
          ip?: unknown
          locale?: string | null
          site_id?: string
          source_surface?: string | null
          status?: string
          suppressed_at?: string | null
          suppression_reason?: string | null
          user_agent?: string | null
          waitlist_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "waitlist_signups_parent_fk"
            columns: ["waitlist_id", "site_id"]
            isOneToOne: false
            referencedRelation: "waitlists"
            referencedColumns: ["id", "site_id"]
          },
        ]
      }
      waitlist_translations: {
        Row: {
          button_label: string | null
          button_loading_label: string | null
          closed_message: string | null
          consent_label: string
          duplicate_body: string | null
          duplicate_headline: string | null
          headline: string | null
          id: string
          launched_message: string | null
          locale: string
          subheadline: string | null
          success_body: string | null
          success_headline: string | null
          waitlist_id: string
        }
        Insert: {
          button_label?: string | null
          button_loading_label?: string | null
          closed_message?: string | null
          consent_label?: string
          duplicate_body?: string | null
          duplicate_headline?: string | null
          headline?: string | null
          id?: string
          launched_message?: string | null
          locale: string
          subheadline?: string | null
          success_body?: string | null
          success_headline?: string | null
          waitlist_id: string
        }
        Update: {
          button_label?: string | null
          button_loading_label?: string | null
          closed_message?: string | null
          consent_label?: string
          duplicate_body?: string | null
          duplicate_headline?: string | null
          headline?: string | null
          id?: string
          launched_message?: string | null
          locale?: string
          subheadline?: string | null
          success_body?: string | null
          success_headline?: string | null
          waitlist_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "waitlist_translations_waitlist_id_fkey"
            columns: ["waitlist_id"]
            isOneToOne: false
            referencedRelation: "waitlists"
            referencedColumns: ["id"]
          },
        ]
      }
      waitlists: {
        Row: {
          campaign_id: string | null
          created_at: string
          description: string | null
          id: string
          intro_mdx: string | null
          launched_at: string | null
          name: string
          reply_to: string | null
          sender_email: string | null
          sender_name: string | null
          site_id: string
          slug: string
          status: string
          updated_at: string
        }
        Insert: {
          campaign_id?: string | null
          created_at?: string
          description?: string | null
          id?: string
          intro_mdx?: string | null
          launched_at?: string | null
          name: string
          reply_to?: string | null
          sender_email?: string | null
          sender_name?: string | null
          site_id: string
          slug: string
          status?: string
          updated_at?: string
        }
        Update: {
          campaign_id?: string | null
          created_at?: string
          description?: string | null
          id?: string
          intro_mdx?: string | null
          launched_at?: string | null
          name?: string
          reply_to?: string | null
          sender_email?: string | null
          sender_name?: string | null
          site_id?: string
          slug?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "waitlists_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waitlists_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      webhook_events: {
        Row: {
          event_type: string
          id: string
          idempotency_key: string
          processed_at: string
        }
        Insert: {
          event_type: string
          id?: string
          idempotency_key: string
          processed_at?: string
        }
        Update: {
          event_type?: string
          id?: string
          idempotency_key?: string
          processed_at?: string
        }
        Relationships: []
      }
      working_today: {
        Row: {
          pinned_at: string
          pipeline_item_id: string
          user_id: string
        }
        Insert: {
          pinned_at?: string
          pipeline_item_id: string
          user_id: string
        }
        Update: {
          pinned_at?: string
          pipeline_item_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "working_today_pipeline_item_id_fkey"
            columns: ["pipeline_item_id"]
            isOneToOne: false
            referencedRelation: "content_pipeline"
            referencedColumns: ["id"]
          },
        ]
      }
      youtube_categories: {
        Row: {
          auto_approve: boolean
          color: string
          created_at: string
          description_en: string | null
          description_pt: string | null
          id: string
          match_keywords: string[]
          name_en: string
          name_pt: string
          site_id: string
          slug: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          auto_approve?: boolean
          color?: string
          created_at?: string
          description_en?: string | null
          description_pt?: string | null
          id?: string
          match_keywords?: string[]
          name_en: string
          name_pt: string
          site_id: string
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          auto_approve?: boolean
          color?: string
          created_at?: string
          description_en?: string | null
          description_pt?: string | null
          id?: string
          match_keywords?: string[]
          name_en?: string
          name_pt?: string
          site_id?: string
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "youtube_categories_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      youtube_channels: {
        Row: {
          authorization_verified_at: string | null
          banner_url: string | null
          channel_id: string
          collection_status: string
          created_at: string
          custom_url: string | null
          description: string | null
          handle: string
          id: string
          last_synced_at: string | null
          locale: string
          name: string
          niche: string | null
          privacy_anomaly_since: string | null
          schedule_label: string | null
          showcase: boolean
          site_id: string
          slug: string
          subscriber_count: number
          sync_enabled: boolean
          sync_schedules: Json
          thumbnail_url: string | null
          updated_at: string
          uploads_playlist_id: string
          video_count: number
        }
        Insert: {
          authorization_verified_at?: string | null
          banner_url?: string | null
          channel_id: string
          collection_status?: string
          created_at?: string
          custom_url?: string | null
          description?: string | null
          handle: string
          id?: string
          last_synced_at?: string | null
          locale: string
          name: string
          niche?: string | null
          privacy_anomaly_since?: string | null
          schedule_label?: string | null
          showcase?: boolean
          site_id: string
          slug?: string
          subscriber_count?: number
          sync_enabled?: boolean
          sync_schedules?: Json
          thumbnail_url?: string | null
          updated_at?: string
          uploads_playlist_id: string
          video_count?: number
        }
        Update: {
          authorization_verified_at?: string | null
          banner_url?: string | null
          channel_id?: string
          collection_status?: string
          created_at?: string
          custom_url?: string | null
          description?: string | null
          handle?: string
          id?: string
          last_synced_at?: string | null
          locale?: string
          name?: string
          niche?: string | null
          privacy_anomaly_since?: string | null
          schedule_label?: string | null
          showcase?: boolean
          site_id?: string
          slug?: string
          subscriber_count?: number
          sync_enabled?: boolean
          sync_schedules?: Json
          thumbnail_url?: string | null
          updated_at?: string
          uploads_playlist_id?: string
          video_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "youtube_channels_niche_fkey"
            columns: ["site_id", "niche"]
            isOneToOne: false
            referencedRelation: "youtube_niches"
            referencedColumns: ["site_id", "slug"]
          },
          {
            foreignKeyName: "youtube_channels_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      youtube_curated_comments: {
        Row: {
          author_avatar_url: string | null
          author_handle: string
          created_at: string
          display_order: number
          id: string
          like_count: number
          published_at: string | null
          site_id: string
          target_locale: string | null
          text_en: string
          text_pt: string
          updated_at: string
          video_id: string
        }
        Insert: {
          author_avatar_url?: string | null
          author_handle: string
          created_at?: string
          display_order?: number
          id?: string
          like_count?: number
          published_at?: string | null
          site_id: string
          target_locale?: string | null
          text_en: string
          text_pt: string
          updated_at?: string
          video_id: string
        }
        Update: {
          author_avatar_url?: string | null
          author_handle?: string
          created_at?: string
          display_order?: number
          id?: string
          like_count?: number
          published_at?: string | null
          site_id?: string
          target_locale?: string | null
          text_en?: string
          text_pt?: string
          updated_at?: string
          video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "youtube_curated_comments_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "youtube_curated_comments_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "youtube_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      youtube_fatigue_alerts: {
        Row: {
          actual_ctr: number | null
          created_at: string | null
          detected_at: string | null
          expected_ctr: number | null
          id: string
          resolved_by_test_id: string | null
          site_id: string
          status: string | null
          video_id: string
          z_score: number
        }
        Insert: {
          actual_ctr?: number | null
          created_at?: string | null
          detected_at?: string | null
          expected_ctr?: number | null
          id?: string
          resolved_by_test_id?: string | null
          site_id: string
          status?: string | null
          video_id: string
          z_score: number
        }
        Update: {
          actual_ctr?: number | null
          created_at?: string | null
          detected_at?: string | null
          expected_ctr?: number | null
          id?: string
          resolved_by_test_id?: string | null
          site_id?: string
          status?: string | null
          video_id?: string
          z_score?: number
        }
        Relationships: [
          {
            foreignKeyName: "youtube_fatigue_alerts_resolved_by_test_id_fkey"
            columns: ["resolved_by_test_id"]
            isOneToOne: false
            referencedRelation: "ab_tests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "youtube_fatigue_alerts_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "youtube_fatigue_alerts_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "youtube_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      youtube_intelligence: {
        Row: {
          analysis_text: string | null
          channel_id: string
          coaching: Json | null
          created_at: string
          expires_at: string | null
          generated_at: string
          id: string
          patterns_detected: Json | null
          recommendations: Json | null
          site_id: string
          source: string
          type: string
          updated_at: string
          video_id: string | null
        }
        Insert: {
          analysis_text?: string | null
          channel_id: string
          coaching?: Json | null
          created_at?: string
          expires_at?: string | null
          generated_at?: string
          id?: string
          patterns_detected?: Json | null
          recommendations?: Json | null
          site_id: string
          source?: string
          type: string
          updated_at?: string
          video_id?: string | null
        }
        Update: {
          analysis_text?: string | null
          channel_id?: string
          coaching?: Json | null
          created_at?: string
          expires_at?: string | null
          generated_at?: string
          id?: string
          patterns_detected?: Json | null
          recommendations?: Json | null
          site_id?: string
          source?: string
          type?: string
          updated_at?: string
          video_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "youtube_intelligence_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "youtube_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "youtube_intelligence_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "youtube_intelligence_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "youtube_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      youtube_intelligence_tasks: {
        Row: {
          channel_id: string | null
          completed_at: string | null
          created_at: string
          error_message: string | null
          failed_at: string | null
          id: string
          refused_at: string | null
          refused_reason: string | null
          released_at: string | null
          requested_at: string
          requested_by: string | null
          result_summary: Json | null
          retry_count: number
          sent: Json | null
          site_id: string
          started_at: string | null
          status: string
          target_fmt: string | null
          target_niche: string | null
          target_own_video_id: string | null
          target_signal_id: string | null
          target_video_id: string | null
          task_type: string
          trigger_type: string
          updated_at: string
        }
        Insert: {
          channel_id?: string | null
          completed_at?: string | null
          created_at?: string
          error_message?: string | null
          failed_at?: string | null
          id?: string
          refused_at?: string | null
          refused_reason?: string | null
          released_at?: string | null
          requested_at?: string
          requested_by?: string | null
          result_summary?: Json | null
          retry_count?: number
          sent?: Json | null
          site_id: string
          started_at?: string | null
          status?: string
          target_fmt?: string | null
          target_niche?: string | null
          target_own_video_id?: string | null
          target_signal_id?: string | null
          target_video_id?: string | null
          task_type?: string
          trigger_type: string
          updated_at?: string
        }
        Update: {
          channel_id?: string | null
          completed_at?: string | null
          created_at?: string
          error_message?: string | null
          failed_at?: string | null
          id?: string
          refused_at?: string | null
          refused_reason?: string | null
          released_at?: string | null
          requested_at?: string
          requested_by?: string | null
          result_summary?: Json | null
          retry_count?: number
          sent?: Json | null
          site_id?: string
          started_at?: string | null
          status?: string
          target_fmt?: string | null
          target_niche?: string | null
          target_own_video_id?: string | null
          target_signal_id?: string | null
          target_video_id?: string | null
          task_type?: string
          trigger_type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "youtube_intelligence_tasks_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "youtube_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "youtube_intelligence_tasks_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "youtube_intelligence_tasks_target_niche_fkey"
            columns: ["site_id", "target_niche"]
            isOneToOne: false
            referencedRelation: "youtube_niches"
            referencedColumns: ["site_id", "slug"]
          },
          {
            foreignKeyName: "youtube_intelligence_tasks_target_own_video_id_fkey"
            columns: ["target_own_video_id"]
            isOneToOne: false
            referencedRelation: "youtube_videos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "youtube_intelligence_tasks_target_video_id_fkey"
            columns: ["target_video_id"]
            isOneToOne: false
            referencedRelation: "competitor_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      youtube_niches: {
        Row: {
          color_dark: string
          color_light: string
          created_at: string
          created_by: string | null
          label: string
          site_id: string
          slug: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          color_dark: string
          color_light: string
          created_at?: string
          created_by?: string | null
          label: string
          site_id: string
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          color_dark?: string
          color_light?: string
          created_at?: string
          created_by?: string | null
          label?: string
          site_id?: string
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "youtube_niches_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      youtube_notes: {
        Row: {
          author_id: string | null
          author_name: string
          channel_id: string
          created_at: string
          id: string
          is_bot: boolean
          site_id: string
          source: string | null
          text: string
        }
        Insert: {
          author_id?: string | null
          author_name: string
          channel_id: string
          created_at?: string
          id?: string
          is_bot?: boolean
          site_id: string
          source?: string | null
          text: string
        }
        Update: {
          author_id?: string | null
          author_name?: string
          channel_id?: string
          created_at?: string
          id?: string
          is_bot?: boolean
          site_id?: string
          source?: string | null
          text?: string
        }
        Relationships: [
          {
            foreignKeyName: "youtube_notes_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "youtube_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "youtube_notes_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      youtube_quota_usage: {
        Row: {
          date: string
          operations: Json | null
          site_id: string
          units_used: number
          updated_at: string | null
        }
        Insert: {
          date: string
          operations?: Json | null
          site_id: string
          units_used?: number
          updated_at?: string | null
        }
        Update: {
          date?: string
          operations?: Json | null
          site_id?: string
          units_used?: number
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "youtube_quota_usage_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      youtube_sync_log: {
        Row: {
          channel_id: string | null
          completed_at: string | null
          created_at: string
          error_message: string | null
          id: string
          mode: string
          quota_used: number
          site_id: string
          started_at: string
          status: string
          videos_found: number
          videos_inserted: number
          videos_updated: number
        }
        Insert: {
          channel_id?: string | null
          completed_at?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          mode: string
          quota_used?: number
          site_id: string
          started_at?: string
          status: string
          videos_found?: number
          videos_inserted?: number
          videos_updated?: number
        }
        Update: {
          channel_id?: string | null
          completed_at?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          mode?: string
          quota_used?: number
          site_id?: string
          started_at?: string
          status?: string
          videos_found?: number
          videos_inserted?: number
          videos_updated?: number
        }
        Relationships: [
          {
            foreignKeyName: "youtube_sync_log_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "youtube_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "youtube_sync_log_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      youtube_video_analytics: {
        Row: {
          avg_view_duration_seconds: number
          comments: number
          created_at: string
          ctr: number
          date: string
          id: string
          impressions: number
          likes: number
          shares: number
          site_id: string
          subscribers_gained: number
          views: number
          views_at_24h: number | null
          views_at_30d: number | null
          views_at_48h: number | null
          views_at_7d: number | null
          youtube_video_id: string
        }
        Insert: {
          avg_view_duration_seconds?: number
          comments?: number
          created_at?: string
          ctr?: number
          date: string
          id?: string
          impressions?: number
          likes?: number
          shares?: number
          site_id: string
          subscribers_gained?: number
          views?: number
          views_at_24h?: number | null
          views_at_30d?: number | null
          views_at_48h?: number | null
          views_at_7d?: number | null
          youtube_video_id: string
        }
        Update: {
          avg_view_duration_seconds?: number
          comments?: number
          created_at?: string
          ctr?: number
          date?: string
          id?: string
          impressions?: number
          likes?: number
          shares?: number
          site_id?: string
          subscribers_gained?: number
          views?: number
          views_at_24h?: number | null
          views_at_30d?: number | null
          views_at_48h?: number | null
          views_at_7d?: number | null
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "youtube_video_analytics_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "youtube_video_analytics_youtube_video_id_fkey"
            columns: ["youtube_video_id"]
            isOneToOne: false
            referencedRelation: "youtube_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      youtube_videos: {
        Row: {
          auto_suggested_category_id: string | null
          avg_view_duration_seconds: number | null
          avg_view_percentage: number | null
          category_id: string | null
          channel_id: string
          cms_notes: string | null
          comment_count: number
          created_at: string
          ctr: number | null
          description: string | null
          description_translation: string | null
          duration: string
          duration_seconds: number
          embeddable: boolean | null
          id: string
          impressions: number | null
          is_featured: boolean
          is_hidden: boolean
          last_analytics_sync_at: string | null
          like_count: number
          live_broadcast_content: string | null
          pinned_until: string | null
          privacy_checked_at: string | null
          privacy_status: string | null
          published_at: string
          retention_curve: Json | null
          site_id: string
          tags: string[]
          thumbnail_hq_url: string | null
          thumbnail_url: string | null
          title: string
          title_translation: string | null
          traffic_sources: Json | null
          updated_at: string
          upload_status: string | null
          version: number
          view_count: number
          view_count_delta_today: number | null
          view_count_yesterday: number | null
          youtube_video_id: string
        }
        Insert: {
          auto_suggested_category_id?: string | null
          avg_view_duration_seconds?: number | null
          avg_view_percentage?: number | null
          category_id?: string | null
          channel_id: string
          cms_notes?: string | null
          comment_count?: number
          created_at?: string
          ctr?: number | null
          description?: string | null
          description_translation?: string | null
          duration?: string
          duration_seconds?: number
          embeddable?: boolean | null
          id?: string
          impressions?: number | null
          is_featured?: boolean
          is_hidden?: boolean
          last_analytics_sync_at?: string | null
          like_count?: number
          live_broadcast_content?: string | null
          pinned_until?: string | null
          privacy_checked_at?: string | null
          privacy_status?: string | null
          published_at: string
          retention_curve?: Json | null
          site_id: string
          tags?: string[]
          thumbnail_hq_url?: string | null
          thumbnail_url?: string | null
          title: string
          title_translation?: string | null
          traffic_sources?: Json | null
          updated_at?: string
          upload_status?: string | null
          version?: number
          view_count?: number
          view_count_delta_today?: number | null
          view_count_yesterday?: number | null
          youtube_video_id: string
        }
        Update: {
          auto_suggested_category_id?: string | null
          avg_view_duration_seconds?: number | null
          avg_view_percentage?: number | null
          category_id?: string | null
          channel_id?: string
          cms_notes?: string | null
          comment_count?: number
          created_at?: string
          ctr?: number | null
          description?: string | null
          description_translation?: string | null
          duration?: string
          duration_seconds?: number
          embeddable?: boolean | null
          id?: string
          impressions?: number | null
          is_featured?: boolean
          is_hidden?: boolean
          last_analytics_sync_at?: string | null
          like_count?: number
          live_broadcast_content?: string | null
          pinned_until?: string | null
          privacy_checked_at?: string | null
          privacy_status?: string | null
          published_at?: string
          retention_curve?: Json | null
          site_id?: string
          tags?: string[]
          thumbnail_hq_url?: string | null
          thumbnail_url?: string | null
          title?: string
          title_translation?: string | null
          traffic_sources?: Json | null
          updated_at?: string
          upload_status?: string | null
          version?: number
          view_count?: number
          view_count_delta_today?: number | null
          view_count_yesterday?: number | null
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "youtube_videos_auto_suggested_category_id_fkey"
            columns: ["auto_suggested_category_id"]
            isOneToOne: false
            referencedRelation: "youtube_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "youtube_videos_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "youtube_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "youtube_videos_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "youtube_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "youtube_videos_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      yt_notifications: {
        Row: {
          ab_test_id: string | null
          action_href: string | null
          created_at: string
          dedup_key: string
          dismissed: boolean
          expired_at: string | null
          id: string
          message: string
          optimization_cycle_id: string | null
          priority: number
          read: boolean
          site_id: string
          suggested_action: string | null
          title: string
          type: string
          youtube_video_id: string | null
        }
        Insert: {
          ab_test_id?: string | null
          action_href?: string | null
          created_at?: string
          dedup_key: string
          dismissed?: boolean
          expired_at?: string | null
          id?: string
          message: string
          optimization_cycle_id?: string | null
          priority: number
          read?: boolean
          site_id: string
          suggested_action?: string | null
          title: string
          type: string
          youtube_video_id?: string | null
        }
        Update: {
          ab_test_id?: string | null
          action_href?: string | null
          created_at?: string
          dedup_key?: string
          dismissed?: boolean
          expired_at?: string | null
          id?: string
          message?: string
          optimization_cycle_id?: string | null
          priority?: number
          read?: boolean
          site_id?: string
          suggested_action?: string | null
          title?: string
          type?: string
          youtube_video_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "yt_notifications_ab_test_id_fkey"
            columns: ["ab_test_id"]
            isOneToOne: false
            referencedRelation: "ab_tests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_notifications_optimization_cycle_id_fkey"
            columns: ["optimization_cycle_id"]
            isOneToOne: false
            referencedRelation: "optimization_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_notifications_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_notifications_youtube_video_id_fkey"
            columns: ["youtube_video_id"]
            isOneToOne: false
            referencedRelation: "youtube_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      yt_own_channel_snapshots: {
        Row: {
          snapshot_date: string
          subscriber_count: number | null
          subscribers_hidden: boolean
          taken_at: string
          video_count: number | null
          view_count: number | null
          youtube_channel_id: string
        }
        Insert: {
          snapshot_date: string
          subscriber_count?: number | null
          subscribers_hidden?: boolean
          taken_at?: string
          video_count?: number | null
          view_count?: number | null
          youtube_channel_id: string
        }
        Update: {
          snapshot_date?: string
          subscriber_count?: number | null
          subscribers_hidden?: boolean
          taken_at?: string
          video_count?: number | null
          view_count?: number | null
          youtube_channel_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "yt_own_channel_snapshots_youtube_channel_id_fkey"
            columns: ["youtube_channel_id"]
            isOneToOne: false
            referencedRelation: "youtube_channels"
            referencedColumns: ["id"]
          },
        ]
      }
      yt_own_channel_state_raw: {
        Row: {
          channel_id: string
          id: number
          observed_at: string
          raw: Json
          site_id: string
          state_sha256: string
        }
        Insert: {
          channel_id: string
          id?: never
          observed_at?: string
          raw: Json
          site_id: string
          state_sha256: string
        }
        Update: {
          channel_id?: string
          id?: never
          observed_at?: string
          raw?: Json
          site_id?: string
          state_sha256?: string
        }
        Relationships: [
          {
            foreignKeyName: "yt_own_channel_state_raw_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "youtube_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_own_channel_state_raw_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      yt_own_collection_attempts: {
        Row: {
          attempt_day: string
          attempts: number
          channel_id: string | null
          error: string | null
          http_status: number | null
          kind: string
          last_attempt_at: string
          outcome: string
          scope_id: string
          scope_type: string
          site_id: string
        }
        Insert: {
          attempt_day: string
          attempts?: number
          channel_id?: string | null
          error?: string | null
          http_status?: number | null
          kind: string
          last_attempt_at?: string
          outcome: string
          scope_id: string
          scope_type: string
          site_id: string
        }
        Update: {
          attempt_day?: string
          attempts?: number
          channel_id?: string | null
          error?: string | null
          http_status?: number | null
          kind?: string
          last_attempt_at?: string
          outcome?: string
          scope_id?: string
          scope_type?: string
          site_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "yt_own_collection_attempts_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "youtube_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_own_collection_attempts_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      yt_own_collection_runs: {
        Row: {
          acao_do_dono: string[]
          escopo: string
          falhas: string[]
          id: number
          ms_existente: number
          ms_passos: Json
          ms_total: number
          ran_at: string
          resumo: Json
        }
        Insert: {
          acao_do_dono?: string[]
          escopo?: string
          falhas?: string[]
          id?: never
          ms_existente: number
          ms_passos?: Json
          ms_total: number
          ran_at?: string
          resumo?: Json
        }
        Update: {
          acao_do_dono?: string[]
          escopo?: string
          falhas?: string[]
          id?: never
          ms_existente?: number
          ms_passos?: Json
          ms_total?: number
          ran_at?: string
          resumo?: Json
        }
        Relationships: []
      }
      yt_own_public_hour_fold_log: {
        Row: {
          channel_id: string
          day: string
          folded_at: string
          intervals_clean: number
          intervals_long: number
          site_id: string
          youtube_video_id: string
        }
        Insert: {
          channel_id: string
          day: string
          folded_at?: string
          intervals_clean: number
          intervals_long: number
          site_id: string
          youtube_video_id: string
        }
        Update: {
          channel_id?: string
          day?: string
          folded_at?: string
          intervals_clean?: number
          intervals_long?: number
          site_id?: string
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "yt_own_public_hour_fold_log_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "youtube_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_own_public_hour_fold_log_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      yt_own_public_hour_map: {
        Row: {
          channel_id: string
          comments_share: number[]
          comments_sum: number[]
          format: string
          likes_share: number[]
          likes_sum: number[]
          long_comments: number
          long_intervals: number
          long_likes: number
          long_views: number
          month: string
          n_intervals: number[]
          neg_comments_n: number
          neg_comments_sum: number
          neg_likes_n: number
          neg_likes_sum: number
          neg_views_n: number
          neg_views_sum: number
          phase: string
          rule_version: number
          site_id: string
          updated_at: string
          video_days_comments: number
          video_days_likes: number
          video_days_views: number
          videos: number
          views_share: number[]
          views_sum: number[]
        }
        Insert: {
          channel_id: string
          comments_share: number[]
          comments_sum: number[]
          format: string
          likes_share: number[]
          likes_sum: number[]
          long_comments?: number
          long_intervals?: number
          long_likes?: number
          long_views?: number
          month: string
          n_intervals: number[]
          neg_comments_n?: number
          neg_comments_sum?: number
          neg_likes_n?: number
          neg_likes_sum?: number
          neg_views_n?: number
          neg_views_sum?: number
          phase: string
          rule_version?: number
          site_id: string
          updated_at?: string
          video_days_comments?: number
          video_days_likes?: number
          video_days_views?: number
          videos?: number
          views_share: number[]
          views_sum: number[]
        }
        Update: {
          channel_id?: string
          comments_share?: number[]
          comments_sum?: number[]
          format?: string
          likes_share?: number[]
          likes_sum?: number[]
          long_comments?: number
          long_intervals?: number
          long_likes?: number
          long_views?: number
          month?: string
          n_intervals?: number[]
          neg_comments_n?: number
          neg_comments_sum?: number
          neg_likes_n?: number
          neg_likes_sum?: number
          neg_views_n?: number
          neg_views_sum?: number
          phase?: string
          rule_version?: number
          site_id?: string
          updated_at?: string
          video_days_comments?: number
          video_days_likes?: number
          video_days_views?: number
          videos?: number
          views_share?: number[]
          views_sum?: number[]
        }
        Relationships: [
          {
            foreignKeyName: "yt_own_public_hour_map_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "youtube_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_own_public_hour_map_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      yt_own_public_video_early: {
        Row: {
          channel_id: string
          comments: number | null
          likes: number | null
          site_id: string
          taken_at: string
          video_id: string | null
          views: number
          youtube_video_id: string
        }
        Insert: {
          channel_id: string
          comments?: number | null
          likes?: number | null
          site_id: string
          taken_at: string
          video_id?: string | null
          views: number
          youtube_video_id: string
        }
        Update: {
          channel_id?: string
          comments?: number | null
          likes?: number | null
          site_id?: string
          taken_at?: string
          video_id?: string | null
          views?: number
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "yt_own_public_video_early_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "youtube_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_own_public_video_early_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_own_public_video_early_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "youtube_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      yt_own_public_video_hourly: {
        Row: {
          channel_id: string
          comments: number | null
          hour_slot: string
          likes: number | null
          site_id: string
          taken_at: string
          video_id: string | null
          views: number
          youtube_video_id: string
        }
        Insert: {
          channel_id: string
          comments?: number | null
          hour_slot: string
          likes?: number | null
          site_id: string
          taken_at: string
          video_id?: string | null
          views: number
          youtube_video_id: string
        }
        Update: {
          channel_id?: string
          comments?: number | null
          hour_slot?: string
          likes?: number | null
          site_id?: string
          taken_at?: string
          video_id?: string | null
          views?: number
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "yt_own_public_video_hourly_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "youtube_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_own_public_video_hourly_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_own_public_video_hourly_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "youtube_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      yt_own_versions_state: {
        Row: {
          channel_id: string
          derived_through: string
          site_id: string
          tracking_since: string
          updated_at: string
        }
        Insert: {
          channel_id: string
          derived_through: string
          site_id: string
          tracking_since: string
          updated_at?: string
        }
        Update: {
          channel_id?: string
          derived_through?: string
          site_id?: string
          tracking_since?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "yt_own_versions_state_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: true
            referencedRelation: "youtube_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_own_versions_state_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      yt_own_video_coverage: {
        Row: {
          channel_id: string
          collected_at: string
          covered_from: string
          covered_to: string
          metric_set: string
          site_id: string
          source: string
          video_id: string | null
          youtube_video_id: string
        }
        Insert: {
          channel_id: string
          collected_at?: string
          covered_from: string
          covered_to: string
          metric_set: string
          site_id: string
          source?: string
          video_id?: string | null
          youtube_video_id: string
        }
        Update: {
          channel_id?: string
          collected_at?: string
          covered_from?: string
          covered_to?: string
          metric_set?: string
          site_id?: string
          source?: string
          video_id?: string | null
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "yt_own_video_coverage_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "youtube_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_own_video_coverage_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_own_video_coverage_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "youtube_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      yt_own_video_daily: {
        Row: {
          avg_view_duration_seconds: number | null
          avg_view_percentage: number | null
          card_click_rate: number | null
          card_impressions: number | null
          channel_id: string
          collected_at: string
          comments: number | null
          day_pt: string
          engaged_views: number | null
          likes: number | null
          metric_version: string
          shares: number | null
          site_id: string
          source: string
          subscribers_gained: number | null
          subscribers_lost: number | null
          video_id: string | null
          views: number | null
          watch_time_minutes: number | null
          youtube_video_id: string
        }
        Insert: {
          avg_view_duration_seconds?: number | null
          avg_view_percentage?: number | null
          card_click_rate?: number | null
          card_impressions?: number | null
          channel_id: string
          collected_at?: string
          comments?: number | null
          day_pt: string
          engaged_views?: number | null
          likes?: number | null
          metric_version: string
          shares?: number | null
          site_id: string
          source?: string
          subscribers_gained?: number | null
          subscribers_lost?: number | null
          video_id?: string | null
          views?: number | null
          watch_time_minutes?: number | null
          youtube_video_id: string
        }
        Update: {
          avg_view_duration_seconds?: number | null
          avg_view_percentage?: number | null
          card_click_rate?: number | null
          card_impressions?: number | null
          channel_id?: string
          collected_at?: string
          comments?: number | null
          day_pt?: string
          engaged_views?: number | null
          likes?: number | null
          metric_version?: string
          shares?: number | null
          site_id?: string
          source?: string
          subscribers_gained?: number | null
          subscribers_lost?: number | null
          video_id?: string | null
          views?: number | null
          watch_time_minutes?: number | null
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "yt_own_video_daily_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "youtube_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_own_video_daily_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_own_video_daily_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "youtube_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      yt_own_video_daily_zeros_bkp: {
        Row: {
          avg_view_duration_seconds: number | null
          avg_view_percentage: number | null
          card_click_rate: number | null
          card_impressions: number | null
          channel_id: string
          collected_at: string
          comments: number | null
          day_pt: string
          engaged_views: number | null
          likes: number | null
          metric_version: string
          shares: number | null
          site_id: string
          source: string
          subscribers_gained: number | null
          subscribers_lost: number | null
          video_id: string | null
          views: number | null
          watch_time_minutes: number | null
          youtube_video_id: string
        }
        Insert: {
          avg_view_duration_seconds?: number | null
          avg_view_percentage?: number | null
          card_click_rate?: number | null
          card_impressions?: number | null
          channel_id: string
          collected_at: string
          comments?: number | null
          day_pt: string
          engaged_views?: number | null
          likes?: number | null
          metric_version: string
          shares?: number | null
          site_id: string
          source: string
          subscribers_gained?: number | null
          subscribers_lost?: number | null
          video_id?: string | null
          views?: number | null
          watch_time_minutes?: number | null
          youtube_video_id: string
        }
        Update: {
          avg_view_duration_seconds?: number | null
          avg_view_percentage?: number | null
          card_click_rate?: number | null
          card_impressions?: number | null
          channel_id?: string
          collected_at?: string
          comments?: number | null
          day_pt?: string
          engaged_views?: number | null
          likes?: number | null
          metric_version?: string
          shares?: number | null
          site_id?: string
          source?: string
          subscribers_gained?: number | null
          subscribers_lost?: number | null
          video_id?: string | null
          views?: number | null
          watch_time_minutes?: number | null
          youtube_video_id?: string
        }
        Relationships: []
      }
      yt_own_video_dim_daily: {
        Row: {
          channel_id: string
          collected_at: string
          day_pt: string
          dim_kind: string
          dim_value: string
          engaged_views: number | null
          metric_version: string
          site_id: string
          source: string
          video_id: string | null
          views: number | null
          watch_time_minutes: number | null
          youtube_video_id: string
        }
        Insert: {
          channel_id: string
          collected_at?: string
          day_pt: string
          dim_kind: string
          dim_value: string
          engaged_views?: number | null
          metric_version: string
          site_id: string
          source?: string
          video_id?: string | null
          views?: number | null
          watch_time_minutes?: number | null
          youtube_video_id: string
        }
        Update: {
          channel_id?: string
          collected_at?: string
          day_pt?: string
          dim_kind?: string
          dim_value?: string
          engaged_views?: number | null
          metric_version?: string
          site_id?: string
          source?: string
          video_id?: string | null
          views?: number | null
          watch_time_minutes?: number | null
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "yt_own_video_dim_daily_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "youtube_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_own_video_dim_daily_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_own_video_dim_daily_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "youtube_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      yt_own_video_meta_daily: {
        Row: {
          ab_test_id: string | null
          ab_variant_id: string | null
          captured_at: string
          channel_id: string
          day_pt: string
          description_sha256: string | null
          description_text: string | null
          duration_seconds: number | null
          is_short: boolean | null
          privacy_status: string | null
          seconds_on_air_analytics: number | null
          seconds_on_air_reporting: number | null
          seconds_other_analytics: number | null
          seconds_other_reporting: number | null
          site_id: string
          tags: string[] | null
          tags_sha256: string | null
          thumbnail_blob_url: string | null
          thumbnail_dhash: string | null
          thumbnail_sha256: string | null
          thumbnail_sha256_at_capture: string | null
          title: string | null
          title_at_capture: string | null
          video_id: string | null
          youtube_video_id: string
        }
        Insert: {
          ab_test_id?: string | null
          ab_variant_id?: string | null
          captured_at: string
          channel_id: string
          day_pt: string
          description_sha256?: string | null
          description_text?: string | null
          duration_seconds?: number | null
          is_short?: boolean | null
          privacy_status?: string | null
          seconds_on_air_analytics?: number | null
          seconds_on_air_reporting?: number | null
          seconds_other_analytics?: number | null
          seconds_other_reporting?: number | null
          site_id: string
          tags?: string[] | null
          tags_sha256?: string | null
          thumbnail_blob_url?: string | null
          thumbnail_dhash?: string | null
          thumbnail_sha256?: string | null
          thumbnail_sha256_at_capture?: string | null
          title?: string | null
          title_at_capture?: string | null
          video_id?: string | null
          youtube_video_id: string
        }
        Update: {
          ab_test_id?: string | null
          ab_variant_id?: string | null
          captured_at?: string
          channel_id?: string
          day_pt?: string
          description_sha256?: string | null
          description_text?: string | null
          duration_seconds?: number | null
          is_short?: boolean | null
          privacy_status?: string | null
          seconds_on_air_analytics?: number | null
          seconds_on_air_reporting?: number | null
          seconds_other_analytics?: number | null
          seconds_other_reporting?: number | null
          site_id?: string
          tags?: string[] | null
          tags_sha256?: string | null
          thumbnail_blob_url?: string | null
          thumbnail_dhash?: string | null
          thumbnail_sha256?: string | null
          thumbnail_sha256_at_capture?: string | null
          title?: string | null
          title_at_capture?: string | null
          video_id?: string | null
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "yt_own_video_meta_daily_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "youtube_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_own_video_meta_daily_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_own_video_meta_daily_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "youtube_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      yt_own_video_public_daily: {
        Row: {
          captured_at: string
          channel_id: string
          comment_count: number | null
          day_pt: string
          like_count: number | null
          site_id: string
          view_count: number | null
          youtube_video_id: string
        }
        Insert: {
          captured_at?: string
          channel_id: string
          comment_count?: number | null
          day_pt: string
          like_count?: number | null
          site_id: string
          view_count?: number | null
          youtube_video_id: string
        }
        Update: {
          captured_at?: string
          channel_id?: string
          comment_count?: number | null
          day_pt?: string
          like_count?: number | null
          site_id?: string
          view_count?: number | null
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "yt_own_video_public_daily_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "youtube_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_own_video_public_daily_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      yt_own_video_reach_daily: {
        Row: {
          channel_id: string
          collected_at: string
          day_pt: string
          metric_version: string
          report_create_time: string
          site_id: string
          source: string
          source_report_id: string
          thumbnail_ctr: number | null
          thumbnail_impressions: number | null
          video_id: string | null
          youtube_video_id: string
        }
        Insert: {
          channel_id: string
          collected_at?: string
          day_pt: string
          metric_version: string
          report_create_time: string
          site_id: string
          source?: string
          source_report_id: string
          thumbnail_ctr?: number | null
          thumbnail_impressions?: number | null
          video_id?: string | null
          youtube_video_id: string
        }
        Update: {
          channel_id?: string
          collected_at?: string
          day_pt?: string
          metric_version?: string
          report_create_time?: string
          site_id?: string
          source?: string
          source_report_id?: string
          thumbnail_ctr?: number | null
          thumbnail_impressions?: number | null
          video_id?: string | null
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "yt_own_video_reach_daily_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "youtube_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_own_video_reach_daily_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_own_video_reach_daily_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "youtube_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      yt_own_video_reach_dim_daily: {
        Row: {
          channel_id: string
          collected_at: string
          day_pt: string
          device_type: string
          metric_version: string
          operating_system: string
          report_create_time: string
          site_id: string
          source_report_id: string
          thumbnail_clicks_est: number | null
          thumbnail_impressions: number | null
          traffic_source_type: string
          video_id: string | null
          youtube_video_id: string
        }
        Insert: {
          channel_id: string
          collected_at?: string
          day_pt: string
          device_type: string
          metric_version: string
          operating_system: string
          report_create_time: string
          site_id: string
          source_report_id: string
          thumbnail_clicks_est?: number | null
          thumbnail_impressions?: number | null
          traffic_source_type: string
          video_id?: string | null
          youtube_video_id: string
        }
        Update: {
          channel_id?: string
          collected_at?: string
          day_pt?: string
          device_type?: string
          metric_version?: string
          operating_system?: string
          report_create_time?: string
          site_id?: string
          source_report_id?: string
          thumbnail_clicks_est?: number | null
          thumbnail_impressions?: number | null
          traffic_source_type?: string
          video_id?: string | null
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "yt_own_video_reach_dim_daily_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "youtube_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_own_video_reach_dim_daily_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_own_video_reach_dim_daily_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "youtube_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      yt_own_video_state_raw: {
        Row: {
          channel_id: string
          id: number
          observed_at: string
          raw: Json
          site_id: string
          state_sha256: string
          youtube_video_id: string
        }
        Insert: {
          channel_id: string
          id?: never
          observed_at?: string
          raw: Json
          site_id: string
          state_sha256: string
          youtube_video_id: string
        }
        Update: {
          channel_id?: string
          id?: never
          observed_at?: string
          raw?: Json
          site_id?: string
          state_sha256?: string
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "yt_own_video_state_raw_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "youtube_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_own_video_state_raw_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      yt_own_video_traffic_detail_daily: {
        Row: {
          channel_id: string
          collected_at: string
          day_pt: string
          detail: string
          detail_hash: string
          metric_version: string
          report_create_time: string
          site_id: string
          source: string
          source_report_id: string
          source_type: string
          video_id: string | null
          views: number | null
          watch_time_minutes: number | null
          youtube_video_id: string
        }
        Insert: {
          channel_id: string
          collected_at?: string
          day_pt: string
          detail: string
          detail_hash: string
          metric_version: string
          report_create_time: string
          site_id: string
          source?: string
          source_report_id: string
          source_type: string
          video_id?: string | null
          views?: number | null
          watch_time_minutes?: number | null
          youtube_video_id: string
        }
        Update: {
          channel_id?: string
          collected_at?: string
          day_pt?: string
          detail?: string
          detail_hash?: string
          metric_version?: string
          report_create_time?: string
          site_id?: string
          source?: string
          source_report_id?: string
          source_type?: string
          video_id?: string | null
          views?: number | null
          watch_time_minutes?: number | null
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "yt_own_video_traffic_detail_daily_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "youtube_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_own_video_traffic_detail_daily_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_own_video_traffic_detail_daily_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "youtube_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      yt_own_video_versions: {
        Row: {
          ab_event: string | null
          ab_test_id: string | null
          ab_variant_id: string | null
          channel_id: string
          created_at: string
          field: string
          first_day_pt: string
          first_seen_at: string
          id: string
          is_current: boolean
          last_day_pt: string
          last_seen_at: string
          origin: string
          pre_registro: boolean
          site_id: string
          thumb_anchor_dhash: string | null
          thumb_blob_url: string | null
          thumb_dhash: string | null
          thumb_sha256: string | null
          thumb_similar: boolean
          value_hash: string
          value_text: string | null
          video_id: string | null
          window_end: string | null
          window_precision: string
          window_start: string | null
          youtube_video_id: string
        }
        Insert: {
          ab_event?: string | null
          ab_test_id?: string | null
          ab_variant_id?: string | null
          channel_id: string
          created_at?: string
          field: string
          first_day_pt: string
          first_seen_at: string
          id?: string
          is_current?: boolean
          last_day_pt: string
          last_seen_at: string
          origin: string
          pre_registro?: boolean
          site_id: string
          thumb_anchor_dhash?: string | null
          thumb_blob_url?: string | null
          thumb_dhash?: string | null
          thumb_sha256?: string | null
          thumb_similar?: boolean
          value_hash: string
          value_text?: string | null
          video_id?: string | null
          window_end?: string | null
          window_precision: string
          window_start?: string | null
          youtube_video_id: string
        }
        Update: {
          ab_event?: string | null
          ab_test_id?: string | null
          ab_variant_id?: string | null
          channel_id?: string
          created_at?: string
          field?: string
          first_day_pt?: string
          first_seen_at?: string
          id?: string
          is_current?: boolean
          last_day_pt?: string
          last_seen_at?: string
          origin?: string
          pre_registro?: boolean
          site_id?: string
          thumb_anchor_dhash?: string | null
          thumb_blob_url?: string | null
          thumb_dhash?: string | null
          thumb_sha256?: string | null
          thumb_similar?: boolean
          value_hash?: string
          value_text?: string | null
          video_id?: string | null
          window_end?: string | null
          window_precision?: string
          window_start?: string | null
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "yt_own_video_versions_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "youtube_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_own_video_versions_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_own_video_versions_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "youtube_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      yt_reporting_jobs: {
        Row: {
          channel_id: string
          created_at: string
          error: string | null
          job_create_time: string | null
          job_id: string | null
          last_create_time: string | null
          last_listed_at: string | null
          report_type_id: string
          site_id: string
          status: string
        }
        Insert: {
          channel_id: string
          created_at?: string
          error?: string | null
          job_create_time?: string | null
          job_id?: string | null
          last_create_time?: string | null
          last_listed_at?: string | null
          report_type_id: string
          site_id: string
          status: string
        }
        Update: {
          channel_id?: string
          created_at?: string
          error?: string | null
          job_create_time?: string | null
          job_id?: string | null
          last_create_time?: string | null
          last_listed_at?: string | null
          report_type_id?: string
          site_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "yt_reporting_jobs_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "youtube_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_reporting_jobs_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      yt_reporting_report_blobs: {
        Row: {
          csv_gz: string
          report_id: string
          site_id: string
        }
        Insert: {
          csv_gz: string
          report_id: string
          site_id: string
        }
        Update: {
          csv_gz?: string
          report_id?: string
          site_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "yt_reporting_report_blobs_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: true
            referencedRelation: "yt_reporting_reports"
            referencedColumns: ["report_id"]
          },
          {
            foreignKeyName: "yt_reporting_report_blobs_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      yt_reporting_reports: {
        Row: {
          blob_lost_at: string | null
          bytes: number | null
          channel_id: string
          create_time: string
          download_attempts: number
          download_url: string
          downloaded_at: string | null
          end_time: string
          error: string | null
          expired_at: string | null
          is_backfill: boolean
          job_expire_time: string | null
          job_id: string
          last_error_at: string | null
          normalized_at: string | null
          report_id: string
          report_type_id: string
          row_count: number | null
          sha256: string | null
          site_id: string
          start_time: string
          status: string
          unmatched_video_ids: Json | null
        }
        Insert: {
          blob_lost_at?: string | null
          bytes?: number | null
          channel_id: string
          create_time: string
          download_attempts?: number
          download_url: string
          downloaded_at?: string | null
          end_time: string
          error?: string | null
          expired_at?: string | null
          is_backfill?: boolean
          job_expire_time?: string | null
          job_id: string
          last_error_at?: string | null
          normalized_at?: string | null
          report_id: string
          report_type_id: string
          row_count?: number | null
          sha256?: string | null
          site_id: string
          start_time: string
          status?: string
          unmatched_video_ids?: Json | null
        }
        Update: {
          blob_lost_at?: string | null
          bytes?: number | null
          channel_id?: string
          create_time?: string
          download_attempts?: number
          download_url?: string
          downloaded_at?: string | null
          end_time?: string
          error?: string | null
          expired_at?: string | null
          is_backfill?: boolean
          job_expire_time?: string | null
          job_id?: string
          last_error_at?: string | null
          normalized_at?: string | null
          report_id?: string
          report_type_id?: string
          row_count?: number | null
          sha256?: string | null
          site_id?: string
          start_time?: string
          status?: string
          unmatched_video_ids?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "yt_reporting_reports_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "youtube_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_reporting_reports_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      yt_watch_alvos: {
        Row: {
          ativo_desde: string
          coleta_ate: string
          created_at: string
          extensoes_curtas: number
          hora_base_min: number
          id: number
          indisponivel_seguidas: number
          motivo_ate: string
          proxima_rodada_em: string
          reter_ate: string | null
          rodadas: number
          rodadas_por_dia: number
          saiu_em: string | null
          saiu_por: string | null
          site_id: string
          tipo: string
          ultima_rodada_em: string | null
          youtube_video_id: string
        }
        Insert: {
          ativo_desde?: string
          coleta_ate: string
          created_at?: string
          extensoes_curtas?: number
          hora_base_min: number
          id?: never
          indisponivel_seguidas?: number
          motivo_ate: string
          proxima_rodada_em: string
          reter_ate?: string | null
          rodadas?: number
          rodadas_por_dia?: number
          saiu_em?: string | null
          saiu_por?: string | null
          site_id: string
          tipo: string
          ultima_rodada_em?: string | null
          youtube_video_id: string
        }
        Update: {
          ativo_desde?: string
          coleta_ate?: string
          created_at?: string
          extensoes_curtas?: number
          hora_base_min?: number
          id?: never
          indisponivel_seguidas?: number
          motivo_ate?: string
          proxima_rodada_em?: string
          reter_ate?: string | null
          rodadas?: number
          rodadas_por_dia?: number
          saiu_em?: string | null
          saiu_por?: string | null
          site_id?: string
          tipo?: string
          ultima_rodada_em?: string | null
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "yt_watch_alvos_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      yt_watch_readings: {
        Row: {
          erro: string | null
          http: number | null
          id: number
          idioma: string | null
          jogador_bloqueado: boolean
          lida_em: string
          miniatura_id: number | null
          origem_rede: string
          renderers_presentes: number
          rendicoes_sqp: number | null
          rodada_id: string
          site_id: string
          titulo_exibido: string | null
          titulo_oficial: string | null
          titulo_oficial_fonte: string | null
          titulos_divergentes: Json | null
          versao_leitor: number
          youtube_video_id: string
        }
        Insert: {
          erro?: string | null
          http?: number | null
          id?: never
          idioma?: string | null
          jogador_bloqueado?: boolean
          lida_em: string
          miniatura_id?: number | null
          origem_rede: string
          renderers_presentes?: number
          rendicoes_sqp?: number | null
          rodada_id: string
          site_id: string
          titulo_exibido?: string | null
          titulo_oficial?: string | null
          titulo_oficial_fonte?: string | null
          titulos_divergentes?: Json | null
          versao_leitor: number
          youtube_video_id: string
        }
        Update: {
          erro?: string | null
          http?: number | null
          id?: never
          idioma?: string | null
          jogador_bloqueado?: boolean
          lida_em?: string
          miniatura_id?: number | null
          origem_rede?: string
          renderers_presentes?: number
          rendicoes_sqp?: number | null
          rodada_id?: string
          site_id?: string
          titulo_exibido?: string | null
          titulo_oficial?: string | null
          titulo_oficial_fonte?: string | null
          titulos_divergentes?: Json | null
          versao_leitor?: number
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "yt_watch_readings_miniatura_id_fkey"
            columns: ["miniatura_id"]
            isOneToOne: false
            referencedRelation: "yt_watch_thumbs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_watch_readings_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      yt_watch_thumbs: {
        Row: {
          altura: number | null
          dhash: string | null
          etag: string | null
          host: string
          http: number | null
          id: number
          largura: number | null
          primeira_vista: string
          sha16: string | null
          site_id: string
          ultima_vista: string
          variante: string
          vistas: number
          youtube_video_id: string
        }
        Insert: {
          altura?: number | null
          dhash?: string | null
          etag?: string | null
          host: string
          http?: number | null
          id?: never
          largura?: number | null
          primeira_vista: string
          sha16?: string | null
          site_id: string
          ultima_vista: string
          variante: string
          vistas?: number
          youtube_video_id: string
        }
        Update: {
          altura?: number | null
          dhash?: string | null
          etag?: string | null
          host?: string
          http?: number | null
          id?: never
          largura?: number | null
          primeira_vista?: string
          sha16?: string | null
          site_id?: string
          ultima_vista?: string
          variante?: string
          vistas?: number
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "yt_watch_thumbs_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      fan_scores: {
        Row: {
          active_days: number | null
          first_seen: string | null
          last_seen: string | null
          platform_count: number | null
          score: number | null
          site_id: string | null
          total_interactions: number | null
          visitor_hash: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fan_interactions_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      instagram_accounts_public: {
        Row: {
          created_at: string | null
          display_slots: number | null
          handle: string | null
          id: string | null
          ig_user_id: string | null
          last_synced_at: string | null
          layout_type: string | null
          locale: string | null
          section_subtitle_en: string | null
          section_subtitle_pt: string | null
          section_title_en: string | null
          section_title_pt: string | null
          site_id: string | null
          sync_enabled: boolean | null
          token_expires_at: string | null
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          display_slots?: number | null
          handle?: string | null
          id?: string | null
          ig_user_id?: string | null
          last_synced_at?: string | null
          layout_type?: string | null
          locale?: string | null
          section_subtitle_en?: string | null
          section_subtitle_pt?: string | null
          section_title_en?: string | null
          section_title_pt?: string | null
          site_id?: string | null
          sync_enabled?: boolean | null
          token_expires_at?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          display_slots?: number | null
          handle?: string | null
          id?: string | null
          ig_user_id?: string | null
          last_synced_at?: string | null
          layout_type?: string | null
          locale?: string | null
          section_subtitle_en?: string | null
          section_subtitle_pt?: string | null
          section_title_en?: string | null
          section_title_pt?: string | null
          site_id?: string | null
          sync_enabled?: boolean | null
          token_expires_at?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "instagram_accounts_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      link_summary_v2: {
        Row: {
          active: boolean | null
          code: string | null
          created_at: string | null
          destination_url: string | null
          expires_at: string | null
          has_qr: boolean | null
          health_status: string | null
          id: string | null
          last30_clicks: number | null
          last30_unique: number | null
          pass_click_ids: boolean | null
          qr_scans: number | null
          redirect_type: number | null
          site_id: string | null
          slug: string | null
          source_type: Database["public"]["Enums"]["link_source_type"] | null
          spark_14d: Json | null
          title: string | null
          total_clicks: number | null
          unique_visitors: number | null
        }
        Relationships: [
          {
            foreignKeyName: "tracked_links_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      linktree_daily_geo: {
        Row: {
          city: string | null
          country: string | null
          device_type: string | null
          event_count: number | null
          event_date: string | null
          hour: number | null
          site_id: string | null
          weekday: number | null
        }
        Relationships: [
          {
            foreignKeyName: "linktree_events_site_fk"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      linktree_device_stats: {
        Row: {
          browser: string | null
          device_type: string | null
          event_count: number | null
          os: string | null
          referrer_source: string | null
          site_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "linktree_events_site_fk"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      newsletter_click_events: {
        Row: {
          clicked_at: string | null
          id: string | null
          ip: string | null
          send_id: string | null
          url: string | null
          user_agent: string | null
        }
        Relationships: []
      }
      newsletter_click_events_unified: {
        Row: {
          clicked_at: string | null
          ip: string | null
          send_id: string | null
          url: string | null
          user_agent: string | null
        }
        Relationships: []
      }
      v_cron_health: {
        Row: {
          duration_secs: number | null
          health: string | null
          jobname: string | null
          last_end: string | null
          last_run: string | null
          last_status: string | null
          return_message: string | null
          schedule: string | null
        }
        Relationships: []
      }
      youtube_channel_stats: {
        Row: {
          channel_id: string | null
          featured_count: number | null
          hidden_count: number | null
          latest_video_at: string | null
          site_id: string | null
          total_likes: number | null
          total_video_count: number | null
          total_views: number | null
        }
        Relationships: [
          {
            foreignKeyName: "youtube_videos_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "youtube_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "youtube_videos_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      yt_own_search_terms: {
        Row: {
          channel_id: string | null
          day_pt: string | null
          sem_termo: boolean | null
          site_id: string | null
          termo: string | null
          video_id: string | null
          views: number | null
          watch_time_minutes: number | null
          youtube_video_id: string | null
        }
        Insert: {
          channel_id?: string | null
          day_pt?: string | null
          sem_termo?: never
          site_id?: string | null
          termo?: string | null
          video_id?: string | null
          views?: number | null
          watch_time_minutes?: number | null
          youtube_video_id?: string | null
        }
        Update: {
          channel_id?: string | null
          day_pt?: string | null
          sem_termo?: never
          site_id?: string | null
          termo?: string | null
          video_id?: string | null
          views?: number | null
          watch_time_minutes?: number | null
          youtube_video_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "yt_own_video_traffic_detail_daily_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "youtube_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_own_video_traffic_detail_daily_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "yt_own_video_traffic_detail_daily_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "youtube_videos"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      ab_lab_formato_atual: {
        Args: { p_ids: string[]; p_site: string }
        Returns: {
          is_short: boolean
          raw: Json
          youtube_video_id: string
        }[]
      }
      ab_lab_volume: {
        Args: { p_site: string; p_videos: string[] }
        Returns: {
          dias_cobertos: number
          publico: boolean
          soma: number
          video_id: string
        }[]
      }
      ab_native_ficha_abrir: {
        Args: { p_site: string; p_usuario: string; p_video: string }
        Returns: {
          atualizada_em: string
          campos: string[]
          criada_em: string
          criada_por: string | null
          descartada_em: string | null
          id: string
          lembrar_em: string | null
          registro_id: string | null
          site_id: string
          studio_aberto_em: string | null
          variantes: Json
          video_id: string
        }
        SetofOptions: {
          from: "*"
          to: "ab_native_fichas"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      ab_native_iniciar: {
        Args: { p_ficha: string; p_site: string; p_usuario: string }
        Returns: Json
      }
      ab_native_poda: {
        Args: { p_agora: string; p_lote: number }
        Returns: number
      }
      ab_native_reproduzir: {
        Args: {
          p_avaliacoes: Json
          p_registros: Json
          p_site: string
          p_video: string
        }
        Returns: number
      }
      ab_native_ultimas: {
        Args: { p_videos: string[] }
        Returns: {
          alguma: boolean
          ultima_em: string
          ultima_id: number
          ultima_ok_em: string
          ultimo_erro: string
          ultimo_erro_em: string
          ultimo_erro_id: number
          ultimo_sem_rodada_em: string
          video_id: string
        }[]
      }
      ab_resume_commit: {
        Args: {
          p_applied_metadata: Json
          p_de: string
          p_seq: number
          p_test_id: string
          p_variant_id: string
        }
        Returns: string
      }
      ab_rotate_commit: {
        Args: {
          p_applied_metadata: Json
          p_cycle_number: number
          p_likes?: number
          p_seq: number
          p_test_id: string
          p_variant_id: string
          p_views?: number
        }
        Returns: string
      }
      ab_settle_claim: {
        Args: {
          p_de: string[]
          p_end_reason: string
          p_extra?: Json
          p_para: string
          p_restore_status: Json
          p_seq: number
          p_test_id: string
          p_vencedor_esperado?: string
        }
        Returns: {
          claimed_seq: number
          stamped_at: string
        }[]
      }
      ab_test_dias_apply: { Args: { p_rows: Json }; Returns: number }
      ab_test_dias_fechar_antigas: {
        Args: { p_antes: string }
        Returns: number
      }
      ab_test_dias_fechar_apagados: {
        Args: { p_test_ids: string[] }
        Returns: number
      }
      ab_test_v2_gravar: {
        Args: {
          p_hist?: Json
          p_so_se_sem_n?: boolean
          p_test_id: string
          p_v2: Json
        }
        Returns: number
      }
      accept_invitation_atomic:
        | { Args: { p_token: string }; Returns: Json }
        | { Args: { p_token_hash: string; p_user_id: string }; Returns: Json }
      activate_research_foco: {
        Args: { p_foco_id: string; p_site_id: string }
        Returns: {
          active: boolean
          author: string
          created_at: string
          description: string | null
          ended_at: string | null
          horizon: string
          id: string
          metric: string | null
          rationale: string | null
          site_id: string
          started_at: string | null
          state: string
          title: string
          updated_at: string
          window_label: string | null
        }
        SetofOptions: {
          from: "*"
          to: "research_focos"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      activate_research_foco_service: {
        Args: { p_foco_id: string; p_site_id: string }
        Returns: {
          active: boolean
          author: string
          created_at: string
          description: string | null
          ended_at: string | null
          horizon: string
          id: string
          metric: string | null
          rationale: string | null
          site_id: string
          started_at: string | null
          state: string
          title: string
          updated_at: string
          window_label: string | null
        }
        SetofOptions: {
          from: "*"
          to: "research_focos"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_user_directory: {
        Args: { p_user_ids: string[] }
        Returns: {
          display_name: string
          email: string
          user_id: string
        }[]
      }
      aggregate_ad_events_yesterday: { Args: never; Returns: number }
      aggregate_content_events: { Args: { p_date?: string }; Returns: Json }
      anonymize_contact_submission: {
        Args: { p_id: string }
        Returns: undefined
      }
      anonymize_old_link_clicks: {
        Args: { p_older_than_days?: number }
        Returns: Json
      }
      apply_competitor_comment_snap: {
        Args: {
          p_comments: Json
          p_mark: number
          p_missing?: string[]
          p_snap: Json
          p_video: string
        }
        Returns: Json
      }
      apply_competitor_field_plan: {
        Args: {
          p_channel_id: string
          p_close: Json
          p_open: Json
          p_site_id: string
        }
        Returns: Json
      }
      apply_competitor_raw_plan: {
        Args: {
          p_channel_id: string
          p_close: Json
          p_open: Json
          p_site_id: string
        }
        Returns: Json
      }
      apply_competitor_tier_plan: {
        Args: {
          p_changes: Json
          p_channel_id: string
          p_site_id: string
          p_today: string
        }
        Returns: Json
      }
      apply_competitor_version_plan: {
        Args: {
          p_changes: Json
          p_close: string[]
          p_open: Json
          p_video_id: string
        }
        Returns: Json
      }
      assign_week_slot: {
        Args: { p_item_id: string; p_slot_day: string; p_slot_hour?: string }
        Returns: Json
      }
      batch_extend_link_expiry: {
        Args: {
          p_campaign?: string
          p_hours?: number
          p_site_id: string
          p_tags?: string[]
        }
        Returns: number
      }
      can_admin_site: { Args: { p_site_id: string }; Returns: boolean }
      can_admin_site_for_user: {
        Args: { p_site_id: string; p_user_id: string }
        Returns: boolean
      }
      can_admin_site_users: { Args: { p_site_id: string }; Returns: boolean }
      can_edit_site: { Args: { p_site_id: string }; Returns: boolean }
      can_edit_site_as: {
        Args: { p_site: string; p_user: string }
        Returns: boolean
      }
      can_publish_site: { Args: { p_site_id: string }; Returns: boolean }
      can_view_private_site: { Args: { p_site_id: string }; Returns: boolean }
      can_view_site: { Args: { p_site_id: string }; Returns: boolean }
      can_view_site_as: {
        Args: { p_site: string; p_user: string }
        Returns: boolean
      }
      cancel_account_deletion_in_grace: {
        Args: { p_token_hash: string }
        Returns: Json
      }
      check_deletion_safety: { Args: { p_user_id: string }; Returns: Json }
      cleanup_excess_auto_snapshots: {
        Args: { p_max_per_playlist?: number }
        Returns: number
      }
      competitor_agenda_claim: {
        Args: {
          p_max_attempts: number
          p_period_key: string
          p_reopen?: boolean
          p_stale?: string
          p_task: string
        }
        Returns: boolean
      }
      competitor_agenda_defer: {
        Args: { p_period_key: string; p_reason: string; p_task: string }
        Returns: boolean
      }
      competitor_agenda_exhaust: {
        Args: {
          p_max_attempts: number
          p_period_key: string
          p_stale?: string
          p_task: string
        }
        Returns: boolean
      }
      competitor_agenda_finish: {
        Args: {
          p_detail: Json
          p_done_n: number
          p_duration_ms: number
          p_left_n: number
          p_period_key: string
          p_reason: string
          p_status: string
          p_task: string
        }
        Returns: boolean
      }
      competitor_agenda_lease_release: {
        Args: { p_holder: string; p_name: string }
        Returns: boolean
      }
      competitor_agenda_lease_take: {
        Args: { p_holder: string; p_name: string; p_ttl: string }
        Returns: boolean
      }
      competitor_agenda_state: {
        Args: { p_period_keys: string[]; p_tasks: string[] }
        Returns: Json
      }
      competitor_archive_suggestions: {
        Args: { p_months: number; p_now: string; p_site: string }
        Returns: Json
      }
      competitor_capture_health: {
        Args: { p_now: string; p_site_id: string }
        Returns: Json
      }
      competitor_cascade_counts: {
        Args: { p_id: string; p_root: string }
        Returns: Json
      }
      competitor_channel_cancel_removal: {
        Args: { p_by: string; p_channel: string; p_site: string }
        Returns: Json
      }
      competitor_channel_comment_impact: {
        Args: { p_channel_id: string; p_site_id: string }
        Returns: Json
      }
      competitor_channel_delete_unarchived: {
        Args: {
          p_actor: string
          p_channel: string
          p_confirm_name: string
          p_motivo: string
          p_site: string
        }
        Returns: Json
      }
      competitor_channel_mark_missing: {
        Args: { p_channel_id: string; p_now: string }
        Returns: Json
      }
      competitor_channel_pause: {
        Args: { p_by: string; p_channel: string; p_site: string }
        Returns: Json
      }
      competitor_channel_pause_covers: {
        Args: { p_channel: string; p_now: string; p_tail: string }
        Returns: boolean
      }
      competitor_channel_purge: {
        Args: {
          p_actor: string
          p_channel: string
          p_ip: string
          p_janela_min: number
          p_site: string
          p_ua: string
        }
        Returns: Json
      }
      competitor_channel_removal_extra: {
        Args: { p_channel: string; p_site: string }
        Returns: Json
      }
      competitor_channel_removal_impact: {
        Args: { p_channel_id: string; p_site_id: string }
        Returns: Json
      }
      competitor_channel_remove: {
        Args: {
          p_actor: string
          p_channel: string
          p_decision: string
          p_site: string
          p_via: string
        }
        Returns: Json
      }
      competitor_channel_remove_archived: {
        Args: { p_actor: string; p_channel: string; p_site: string }
        Returns: Json
      }
      competitor_channel_request_removal: {
        Args: {
          p_by: string
          p_channel: string
          p_motivo: string
          p_site: string
        }
        Returns: Json
      }
      competitor_channel_unpause: {
        Args: { p_by: string; p_channel: string; p_site: string }
        Returns: Json
      }
      competitor_comment_due: {
        Args: {
          p_fast_reasons?: string[]
          p_limit: number
          p_marks: Json
          p_now: string
          p_retry_after: string
          p_retry_fast?: string
          p_since?: string
          p_site_id?: string
        }
        Returns: {
          channel_row_id: string
          channel_subscribers: number
          channel_subscribers_hidden: boolean
          channel_youtube_id: string
          deadline: string
          mark: number
          prev_status: string
          site_id: string
          stored_n: number
          t0: string
          total_due: number
          video_checked_at: string
          video_comment_count: number
          video_id: string
          youtube_video_id: string
        }[]
      }
      competitor_comment_health: {
        Args: {
          p_grace: string
          p_identity_days: number
          p_marks: Json
          p_now: string
          p_since?: string
          p_site_id: string
        }
        Returns: Json
      }
      competitor_comment_identity_purge: {
        Args: { p_site_id?: string }
        Returns: Json
      }
      competitor_comments_preview: {
        Args: { p_channel: string; p_comment_ids: number[]; p_site: string }
        Returns: Json
      }
      competitor_comments_purge: {
        Args: {
          p_actor: string
          p_channel: string
          p_comment_ids: number[]
          p_ip: string
          p_site: string
          p_ua: string
        }
        Returns: Json
      }
      competitor_hourly_health: {
        Args: {
          p_age_days: number
          p_cap: number
          p_now: string
          p_site_id: string
        }
        Returns: Json
      }
      competitor_jsonb_sum: { Args: { p_a: Json; p_b: Json }; Returns: Json }
      competitor_mark_missing: {
        Args: { p_channel_id: string; p_now: string; p_video_ids: string[] }
        Returns: Json
      }
      competitor_marks_apply: {
        Args: {
          p_gap_hours: number
          p_gap_hours_day1: number
          p_marks: Json
          p_misses: Json
          p_now: string
          p_rule_version: number
        }
        Returns: Json
      }
      competitor_marks_health: {
        Args: { p_gap_hours: number; p_gap_hours_day1: number; p_now: string }
        Returns: Json
      }
      competitor_marks_pending: {
        Args: {
          p_gap_hours: number
          p_gap_hours_day1: number
          p_limit: number
          p_now: string
          p_rule_version: number
        }
        Returns: Json
      }
      competitor_missing_count: { Args: { p_site: string }; Returns: Json }
      competitor_missing_keep: {
        Args: {
          p_actor: string
          p_comment_ids: number[]
          p_ids: string[]
          p_ip: string
          p_kind: string
          p_site: string
          p_ua: string
        }
        Returns: Json
      }
      competitor_missing_proof: {
        Args: { p_now: string; p_site: string }
        Returns: Json
      }
      competitor_purge_preview: {
        Args: {
          p_id: string
          p_janela_min: number
          p_kind: string
          p_site: string
        }
        Returns: Json
      }
      competitor_removed_blobs_done: {
        Args: { p_done: string[]; p_item: number; p_site: string }
        Returns: Json
      }
      competitor_removed_comment_groups: {
        Args: { p_site: string }
        Returns: Json
      }
      competitor_return_decide: {
        Args: {
          p_actor: string
          p_decision: string
          p_ip: string
          p_item: number
          p_site: string
          p_ua: string
        }
        Returns: Json
      }
      competitor_series_health: {
        Args: { p_now: string; p_site_id: string }
        Returns: Json
      }
      competitor_video_purge: {
        Args: {
          p_actor: string
          p_ip: string
          p_janela_min: number
          p_site: string
          p_ua: string
          p_video: string
        }
        Returns: Json
      }
      competitor_x3_guard: {
        Args: { p_channel: string; p_site: string }
        Returns: undefined
      }
      competitor_x3_items_record: {
        Args: {
          p_channel: string
          p_complete: boolean
          p_now: string
          p_playlist: string
          p_reason: string
          p_rows: Json
          p_site: string
          p_status: string
        }
        Returns: Json
      }
      competitor_x3_playlists_record: {
        Args: {
          p_channel: string
          p_complete: boolean
          p_now: string
          p_ocultas?: boolean
          p_rows: Json
          p_site: string
        }
        Returns: Json
      }
      competitor_x3_sections_record: {
        Args: {
          p_channel: string
          p_now: string
          p_raw: Json
          p_sha: string
          p_site: string
        }
        Returns: number
      }
      competitor_x3_visit_close: {
        Args: {
          p_channel: string
          p_ciclo: boolean
          p_left: number
          p_list_read?: number
          p_list_total?: number
          p_lista_vazia: boolean
          p_now: string
          p_reason: string
          p_secoes_vazias: boolean
          p_site: string
          p_status: string
          p_units: number
        }
        Returns: undefined
      }
      confirm_newsletter_subscription: {
        Args: { p_token_hash: string }
        Returns: Json
      }
      contact_rate_check: {
        Args: { p_email: string; p_ip: string; p_site_id: string }
        Returns: boolean
      }
      count_orphan_media_assets: {
        Args: { p_site_id: string }
        Returns: number
      }
      create_link_clicks_partition: {
        Args: {
          p_end_date: string
          p_partition_name: string
          p_start_date: string
        }
        Returns: string
      }
      create_linktree_events_partition: {
        Args: {
          p_end_date: string
          p_partition_name: string
          p_start_date: string
        }
        Returns: string
      }
      create_monthly_partitions: {
        Args: { p_months_ahead?: number }
        Returns: undefined
      }
      create_waitlist_with_translation: {
        Args: {
          p_campaign_id: string
          p_description: string
          p_headline: string
          p_intro_mdx: string
          p_locale: string
          p_name: string
          p_reply_to: string
          p_sender_email: string
          p_sender_name: string
          p_site_id: string
          p_slug: string
        }
        Returns: Json
      }
      create_yt_notification: {
        Args: {
          p_ab_test_id?: string
          p_action_href?: string
          p_cycle_id?: string
          p_dedup_key: string
          p_message: string
          p_priority: number
          p_site_id: string
          p_suggested_action?: string
          p_title: string
          p_type: string
          p_video_id?: string
        }
        Returns: string
      }
      cron_purge_cron_runs: { Args: never; Returns: undefined }
      cron_purge_old_contact_submissions: { Args: never; Returns: undefined }
      cron_purge_sent_emails: { Args: never; Returns: undefined }
      cron_purge_used_dsar_tokens: { Args: never; Returns: undefined }
      cron_purge_yt_own_collection_attempts: { Args: never; Returns: undefined }
      cron_try_lock: { Args: { p_job: string }; Returns: boolean }
      cron_unlock: { Args: { p_job: string }; Returns: boolean }
      expire_old_yt_notifications: { Args: never; Returns: number }
      find_orphan_media_assets: {
        Args: { p_grace_days?: number }
        Returns: string[]
      }
      generate_link_code: { Args: { p_site_id: string }; Returns: string }
      get_anonymous_consents: {
        Args: { p_anonymous_id: string }
        Returns: {
          anonymous_id: string | null
          category: string
          consent_text_id: string
          granted: boolean
          granted_at: string
          id: string
          ip: unknown
          site_id: string | null
          user_agent: string | null
          user_id: string | null
          withdrawn_at: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "consents"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      get_audience_countries: {
        Args: { p_end: string; p_site_id: string; p_start: string }
        Returns: {
          country: string
          percentage: number
        }[]
      }
      get_audience_devices: {
        Args: { p_end: string; p_site_id: string; p_start: string }
        Returns: {
          device_type: string
          percentage: number
        }[]
      }
      get_audience_sources: {
        Args: { p_end: string; p_site_id: string; p_start: string }
        Returns: {
          percentage: number
          referrer_src: string
        }[]
      }
      get_invitation_by_token: { Args: { p_token_hash: string }; Returns: Json }
      get_site_branding: { Args: { p_site_id: string }; Returns: Json }
      get_top_links_analytics: {
        Args: {
          p_end: string
          p_limit?: number
          p_site_id: string
          p_start: string
        }
        Returns: {
          clicks: number
          code: string
          conversions: number
          id: string
          source: string
          top_country: string
          top_device: string
          unique_clicks: number
        }[]
      }
      get_top_posts_analytics: {
        Args: {
          p_end: string
          p_limit?: number
          p_site_id: string
          p_start: string
        }
        Returns: {
          avg_depth: number
          avg_time: number
          id: string
          reads_complete: number
          status: string
          title: string
          unique_views: number
          views: number
        }[]
      }
      get_top_referrers: {
        Args: {
          p_end: string
          p_limit?: number
          p_site_id: string
          p_start: string
        }
        Returns: {
          clicks: number
          domain: string
        }[]
      }
      get_utm_campaigns: {
        Args: { p_end: string; p_site_id: string; p_start: string }
        Returns: {
          campaign: string
          clicks: number
          conversions: number
          medium: string
          rate: number
        }[]
      }
      increment_invitation_resend: {
        Args: { p_id: string }
        Returns: undefined
      }
      increment_link_clicks: {
        Args: { p_is_unique?: boolean; p_link_id: string }
        Returns: undefined
      }
      instagram_mark_token_invalid: {
        Args: {
          p_account: string
          p_fatal: boolean
          p_force_reason?: boolean
          p_mode?: string
          p_reason: string
          p_site: string
        }
        Returns: {
          out_token_error_at: string
        }[]
      }
      is_admin: { Args: never; Returns: boolean }
      is_member_staff: { Args: never; Returns: boolean }
      is_org_admin: { Args: { p_org_id: string }; Returns: boolean }
      is_org_admin_as: {
        Args: { p_org: string; p_user: string }
        Returns: boolean
      }
      is_org_staff: { Args: { p_org_id: string }; Returns: boolean }
      is_org_staff_for_user: {
        Args: { p_org_id: string; p_user_id: string }
        Returns: boolean
      }
      is_staff: { Args: never; Returns: boolean }
      is_super_admin: { Args: never; Returns: boolean }
      is_super_admin_as: { Args: { p_user: string }; Returns: boolean }
      jsonb_num_merge: {
        Args: { p_add: Json; p_base: Json; p_max: Json }
        Returns: Json
      }
      lgpd_phase1_cleanup: {
        Args: { p_pre_capture: Json; p_user_id: string }
        Returns: undefined
      }
      lgpd_phase3_prenullify_fks: {
        Args: { p_user_id: string }
        Returns: undefined
      }
      merge_anonymous_consents: {
        Args: { p_anonymous_id: string }
        Returns: Json
      }
      newsletter_rate_check: {
        Args: { p_email: string; p_ip: string; p_site_id: string }
        Returns: boolean
      }
      newsletter_sends_funnel: {
        Args: { p_edition_ids: string[] }
        Returns: {
          clicked_count: number
          delivered_count: number
          opened_count: number
          total_sends: number
        }[]
      }
      newsletter_sends_recent_activity: {
        Args: { p_edition_ids: string[]; p_limit?: number }
        Returns: {
          clicked_at: string
          edition_id: string
          opened_at: string
          subscriber_email: string
        }[]
      }
      niche_signal_efeitos_gravar: {
        Args: { p_bracos: Json; p_linhas: Json; p_site: string }
        Returns: Json
      }
      niche_signal_medida_contagem: {
        Args: { p_janela_dias: number; p_site: string }
        Returns: Json
      }
      niche_signal_pares_abertos: {
        Args: { p_janela_dias: number; p_metricas: string[]; p_site: string }
        Returns: {
          canal_id: string
          chave: string
          metricas_faltantes: string[]
          outlier_published_at: string
          outlier_video_id: string
          signal_id: string
          videos_alvo: string[]
          videos_controle: string[]
        }[]
      }
      niche_signal_pares_base: {
        Args: { p_janela_dias: number; p_site: string }
        Returns: {
          canal_id: string
          chave: string
          em_evidence: boolean
          outlier_published_at: string
          outlier_video_id: string
          signal_id: string
        }[]
      }
      niche_signals_adiar: {
        Args: { p_id: string; p_por: string; p_site: string }
        Returns: Json
      }
      niche_signals_ancoras: {
        Args: { p_site: string }
        Returns: {
          subject_key: string
          video_id: string
        }[]
      }
      niche_signals_dispensar: {
        Args: {
          p_id: string
          p_motivo: string
          p_por: string
          p_site: string
          p_status: string
        }
        Returns: Json
      }
      niche_signals_expirar: { Args: { p_site: string }; Returns: number }
      niche_signals_gravar: {
        Args: {
          p_estado: Json
          p_linha_de_base: boolean
          p_lote: Json
          p_site: string
          p_vistos: Json
        }
        Returns: Json
      }
      niche_signals_mesclar_evidence: {
        Args: { p_antiga: Json; p_nova: Json }
        Returns: Json
      }
      niche_signals_sincronizar_sino: {
        Args: { p_site: string }
        Returns: undefined
      }
      normalize_utm_value: {
        Args: { field_name: string; raw_value: string }
        Returns: string
      }
      obs_ai_aprovar_conexao: {
        Args: {
          p_agora: string
          p_codigo_hash: string
          p_pedido_hash: string
          p_site: string
          p_user: string
        }
        Returns: {
          cliente: string
          conexao_id: string
          motivo: string
          redirect_uri: string
          state: string
        }[]
      }
      obs_ai_conferir_teto: {
        Args: { p_site: string; p_user: string }
        Returns: undefined
      }
      obs_ai_cortar: {
        Args: {
          p_agora: string
          p_cliente: string
          p_site: string
          p_user: string
        }
        Returns: {
          id: string
          motivo: string
          tabela: string
        }[]
      }
      obs_ai_estender_liberacao: {
        Args: { p_agora: string; p_dias: number; p_liberacao: string }
        Returns: {
          expires_at: string
          motivo: string
        }[]
      }
      obs_ai_girar_refresh: {
        Args: {
          p_agora: string
          p_client: string
          p_hash: string
          p_novo_acesso: string
          p_novo_refresh: string
        }
        Returns: {
          acesso_expira: string
          motivo: string
          refresh_expira: string
        }[]
      }
      obs_ai_liberar: {
        Args: {
          p_agora: string
          p_dias: number
          p_site: string
          p_user: string
        }
        Returns: {
          expires_at: string
          liberacao_id: string
          motivo: string
        }[]
      }
      obs_ai_liberar_cliente: {
        Args: { p_cliente: string; p_site: string; p_user: string }
        Returns: {
          bloqueios: string[]
          motivo: string
        }[]
      }
      obs_ai_log_recusa_consentimento: {
        Args: {
          p_agora: string
          p_cliente: string
          p_desfecho: string
          p_motivo: string
          p_site: string
          p_user: string
        }
        Returns: undefined
      }
      obs_ai_motivo_inelegivel: {
        Args: { p_agora: string; p_site: string; p_user: string }
        Returns: string
      }
      obs_ai_negar_pedido: {
        Args: { p_pedido_hash: string; p_site: string; p_user: string }
        Returns: {
          motivo: string
          redirect_uri: string
          state: string
        }[]
      }
      obs_ai_podar_clientes: {
        Args: { p_agora: string; p_max: number }
        Returns: number
      }
      obs_ai_rate_hit: {
        Args: { p_key: string; p_now: string }
        Returns: {
          no_dia: number
          no_minuto: number
        }[]
      }
      obs_ai_rate_hit_v2: {
        Args: { p_key: string; p_now: string; p_user: string }
        Returns: {
          no_dia: number
          no_dia_pessoa: number
          no_minuto: number
        }[]
      }
      obs_ai_rate_ip_hit: {
        Args: {
          p_grain: string
          p_hash: string
          p_limite: number
          p_now: string
          p_teto_dia: number
        }
        Returns: {
          estourou: boolean
          n: number
          n_dia: number
        }[]
      }
      obs_ai_resolver_token: {
        Args: { p_agora: string; p_hash: string; p_tipo: string }
        Returns: {
          client_id: string
          cliente: string
          conexao_id: string
          familia: string
          key_id: string
          liberacao_expira: string
          site_id: string
          token_expira: string
          token_id: string
          used_at: string
          user_id: string
        }[]
      }
      obs_ai_revogar_lgpd: { Args: { p_user: string }; Returns: number }
      obs_ai_revogar_token: {
        Args: { p_agora: string; p_hash: string }
        Returns: undefined
      }
      obs_ai_trocar_codigo: {
        Args: {
          p_acesso_hash: string
          p_agora: string
          p_client: string
          p_hash: string
          p_redirect: string
          p_refresh_hash: string
          p_verifier_s256: string
        }
        Returns: {
          acesso_expira: string
          motivo: string
          refresh_expira: string
        }[]
      }
      obs_archive_absence_prune: { Args: { p_dias?: number }; Returns: number }
      obs_archive_after_auto: {
        Args: {
          p_class: string
          p_dry_run: boolean
          p_mode: string
          p_month: string
          p_resp: Json
          p_site: string
        }
        Returns: Json
      }
      obs_archive_agora: { Args: never; Returns: string }
      obs_archive_antigas_open: { Args: { p_site: string }; Returns: number }
      obs_archive_apagar_da_antiga: {
        Args: { p_alvo: string; p_site: string }
        Returns: Json
      }
      obs_archive_apagar_do_item: {
        Args: { p_item: number; p_site: string }
        Returns: Json
      }
      obs_archive_arquivos_da_unidade: {
        Args: { p_unit: string }
        Returns: Json
      }
      obs_archive_arquivos_do_canal: {
        Args: { p_ref: string; p_site: string }
        Returns: Json
      }
      obs_archive_atraso: { Args: { p_site: string }; Returns: Json }
      obs_archive_atraso_itens: {
        Args: { p_site: string }
        Returns: {
          canal: string
          classe: string
          desde: string
          mes: string
          tabela: string
          tipo: string
        }[]
      }
      obs_archive_attest_b2: {
        Args: { p_body: Json; p_site: string }
        Returns: Json
      }
      obs_archive_attest_b2_dono: {
        Args: {
          p_by: string
          p_class: string
          p_itens: Json
          p_month: string
          p_site: string
        }
        Returns: Json
      }
      obs_archive_attest_nas: {
        Args: { p_body: Json; p_site: string }
        Returns: Json
      }
      obs_archive_attest_prefixos: {
        Args: {
          p_execucao: string
          p_filhos: Json
          p_fonte: string
          p_prefixos: Json
          p_site: string
        }
        Returns: Json
      }
      obs_archive_aviso: { Args: { p_site: string }; Returns: Json }
      obs_archive_b2_aceitar_paginas: {
        Args: { p_run: string; p_site: string }
        Returns: undefined
      }
      obs_archive_b2_atrasados: {
        Args: { p_dias: number; p_site: string }
        Returns: number
      }
      obs_archive_b2_file_info: {
        Args: { p_id: string; p_site: string }
        Returns: {
          class: string
          cmp_soma: boolean
          exp_rows: number
          exp_sha: string
          exp_soma: number
          month: string
          received_at: string
        }[]
      }
      obs_archive_b2_franquia_mes: { Args: never; Returns: number }
      obs_archive_b2_month_state: {
        Args: { p_class: string; p_month: string; p_site: string }
        Returns: Json
      }
      obs_archive_b2_pede_completo: {
        Args: { p_site: string }
        Returns: boolean
      }
      obs_archive_b2_plan: {
        Args: { p_completo: boolean; p_cursor: string; p_site: string }
        Returns: Json
      }
      obs_archive_b2_plan_base: {
        Args: { p_completo: boolean; p_cursor: string; p_site: string }
        Returns: Json
      }
      obs_archive_b2_recompute_month: {
        Args: {
          p_class: string
          p_month: string
          p_result: string
          p_site: string
          p_via: string
        }
        Returns: undefined
      }
      obs_archive_b2_retirar: {
        Args: { p_id: string; p_result: string; p_site: string; p_via: string }
        Returns: undefined
      }
      obs_archive_b2_run_gate: {
        Args: { p_item: Json; p_run: string; p_site: string }
        Returns: string
      }
      obs_archive_b2_teto_cor: { Args: { p_site: string }; Returns: string }
      obs_archive_b2_teto_dia: { Args: { p_site: string }; Returns: number }
      obs_archive_blobs_done: {
        Args: {
          p_batch: string
          p_channel_ref: string
          p_site: string
          p_urls: string[]
        }
        Returns: number
      }
      obs_archive_caminho_unidade: {
        Args: {
          p_class: string
          p_month: string
          p_parte?: number
          p_ref: string
          p_table: string
          p_ver: number
        }
        Returns: string
      }
      obs_archive_can_redo: {
        Args: {
          p_channel: string
          p_class: string
          p_dropped: string
          p_month: string
          p_site: string
          p_table: string
        }
        Returns: boolean
      }
      obs_archive_channel_archive_impact: {
        Args: { p_channel: string; p_site: string }
        Returns: Json
      }
      obs_archive_channel_blobs: {
        Args: { p_ref: string; p_site: string }
        Returns: string[]
      }
      obs_archive_channel_counts: {
        Args: { p_channel: string }
        Returns: {
          control_sum: number
          period_start: string
          row_count: number
          table_name: string
        }[]
      }
      obs_archive_channel_is_removed: {
        Args: { p_channel_ref: string; p_site: string }
        Returns: Json
      }
      obs_archive_channel_removal_decide: {
        Args: { p_actor: string; p_channel_ref: string; p_site: string }
        Returns: Json
      }
      obs_archive_channel_unit_hashes: {
        Args: {
          p_channel: string
          p_class: string
          p_month: string
          p_site: string
        }
        Returns: Json
      }
      obs_archive_channel_units: {
        Args: {
          p_channel: string
          p_class: string
          p_month: string
          p_site: string
        }
        Returns: Json
      }
      obs_archive_conferir_canal: {
        Args: {
          p_channel: string
          p_class: string
          p_control_sum: number
          p_gravar: boolean
          p_hash: string
          p_month: string
          p_rel: unknown
          p_row_count: number
          p_site: string
          p_table: string
        }
        Returns: boolean
      }
      obs_archive_confirm_nas: {
        Args: {
          p_batch: string
          p_by: string
          p_channel: string
          p_site: string
        }
        Returns: Json
      }
      obs_archive_content_hash: {
        Args: {
          p_channel: string
          p_class: string
          p_month: string
          p_site: string
          p_table: string
        }
        Returns: {
          control_sum: string
          hash_conteudo: string
          row_count: number
        }[]
      }
      obs_archive_content_hash_rel: {
        Args: {
          p_channel: string
          p_class: string
          p_month: string
          p_rel: unknown
          p_site: string
          p_table: string
        }
        Returns: {
          control_sum: string
          hash_conteudo: string
          row_count: number
        }[]
      }
      obs_archive_cur_group: {
        Args: {
          p_channel: string
          p_class: string
          p_month: string
          p_site: string
        }
        Returns: {
          absent_first_at: string | null
          absent_last_at: string | null
          channel_ref: string
          class: string
          control_sum: number | null
          csv_sha256: string | null
          dropped_at: string | null
          dropped_by: string | null
          exported_at: string
          file_bytes: number | null
          hash_conteudo: string
          id: string
          lost_at: string | null
          lost_by: string | null
          lost_reason: string | null
          max_key: string | null
          min_key: string | null
          month: string
          nas_attested_at: string | null
          nas_reported_at: string | null
          nas_unreadable_at: string | null
          nas_withdrawn_at: string | null
          nas_withdrawn_reason: string | null
          origem: string
          parts: number
          purge_ref: string | null
          purged_at: string | null
          purged_by: string | null
          received_at: string | null
          received_control_sum: number | null
          received_row_count: number | null
          received_sha256: string | null
          redo_reason: string | null
          row_count: number
          schema_fp: string
          sha256_bytes: string | null
          site_id: string
          superseded_at: string | null
          table_name: string
          version: number
        }[]
        SetofOptions: {
          from: "*"
          to: "obs_archive_units"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      obs_archive_current_units: {
        Args: { p_class: string; p_month: string; p_site: string }
        Returns: {
          absent_first_at: string | null
          absent_last_at: string | null
          channel_ref: string
          class: string
          control_sum: number | null
          csv_sha256: string | null
          dropped_at: string | null
          dropped_by: string | null
          exported_at: string
          file_bytes: number | null
          hash_conteudo: string
          id: string
          lost_at: string | null
          lost_by: string | null
          lost_reason: string | null
          max_key: string | null
          min_key: string | null
          month: string
          nas_attested_at: string | null
          nas_reported_at: string | null
          nas_unreadable_at: string | null
          nas_withdrawn_at: string | null
          nas_withdrawn_reason: string | null
          origem: string
          parts: number
          purge_ref: string | null
          purged_at: string | null
          purged_by: string | null
          received_at: string | null
          received_control_sum: number | null
          received_row_count: number | null
          received_sha256: string | null
          redo_reason: string | null
          row_count: number
          schema_fp: string
          sha256_bytes: string | null
          site_id: string
          superseded_at: string | null
          table_name: string
          version: number
        }[]
        SetofOptions: {
          from: "*"
          to: "obs_archive_units"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      obs_archive_descartados_sem_releitura: {
        Args: { p_dias: number; p_site: string }
        Returns: number
      }
      obs_archive_detach_month: {
        Args: {
          p_by: string
          p_dry_run?: boolean
          p_mode?: string
          p_month: string
          p_site: string
          p_table: string
        }
        Returns: Json
      }
      obs_archive_diff: {
        Args: { p_batch: string; p_channel: string; p_site: string }
        Returns: {
          db_rows: number
          db_sum: number
          file_rows: number
          file_sum: number
          period_start: string
          table_name: string
        }[]
      }
      obs_archive_discard_core: {
        Args: {
          p_by: string
          p_class: string
          p_mode: string
          p_month: string
          p_rel: unknown
          p_site: string
          p_table: string
        }
        Returns: Json
      }
      obs_archive_discard_month: {
        Args: {
          p_by: string
          p_dry_run?: boolean
          p_mode?: string
          p_month: string
          p_site: string
          p_table: string
        }
        Returns: Json
      }
      obs_archive_drop_month: {
        Args: {
          p_by: string
          p_dry_run?: boolean
          p_mode?: string
          p_month: string
          p_site: string
          p_table: string
        }
        Returns: Json
      }
      obs_archive_due_on: {
        Args: { p_margin: number; p_month: string }
        Returns: string
      }
      obs_archive_em_transito: { Args: { p_site: string }; Returns: Json }
      obs_archive_etapa: {
        Args: {
          p_agora: string
          p_lig: boolean
          p_min_last: string
          p_nao_checado: number
          p_sem_nas: number
          p_sem_primeiro: number
          p_sem_snap: number
        }
        Returns: string
      }
      obs_archive_excluded: {
        Args: never
        Returns: {
          reason: string
          table_name: string
        }[]
      }
      obs_archive_exit_check: {
        Args: { p_by: string; p_month: string; p_site: string; p_table: string }
        Returns: Json
      }
      obs_archive_exit_class: { Args: { p_table: string }; Returns: string }
      obs_archive_expected_units: {
        Args: { p_class: string; p_month: string; p_site: string }
        Returns: {
          channel_ref: string
          table_name: string
        }[]
      }
      obs_archive_expurgo_block: {
        Args: {
          p_alvo: number
          p_item_id: number
          p_motivo: string
          p_site: string
        }
        Returns: Json
      }
      obs_archive_expurgo_open: {
        Args: { p_item_id: number; p_site: string }
        Returns: Json
      }
      obs_archive_expurgo_record: {
        Args: { p_grupo: Json; p_item_id: number; p_site: string }
        Returns: Json
      }
      obs_archive_expurgo_unblock: {
        Args: { p_alvo: number; p_site: string }
        Returns: Json
      }
      obs_archive_filho_do_arquivo: {
        Args: { p_id: string; p_site: string }
        Returns: string
      }
      obs_archive_first_month: {
        Args: { p_class: string; p_site: string }
        Returns: string
      }
      obs_archive_gate: {
        Args: {
          p_by: string
          p_class: string
          p_conds: number[]
          p_dry_run: boolean
          p_mode: string
          p_month: string
          p_rel: unknown
          p_site: string
          p_table: string
        }
        Returns: Json
      }
      obs_archive_grupo_pronto: {
        Args: {
          p_channel: string
          p_class: string
          p_month: string
          p_site: string
        }
        Returns: boolean
      }
      obs_archive_guard: {
        Args: {
          p_batch: string
          p_channel: string
          p_need: string
          p_site: string
        }
        Returns: undefined
      }
      obs_archive_heartbeat_write: {
        Args: { p_body: Json; p_site: string; p_worker: string }
        Returns: Json
      }
      obs_archive_hoje_sp: { Args: never; Returns: string }
      obs_archive_horaria_desde: {
        Args: { p_site: string }
        Returns: {
          desde: string
          precisao: string
        }[]
      }
      obs_archive_invariante_faltam: { Args: never; Returns: string[] }
      obs_archive_is_site_admin: {
        Args: { p_site: string; p_user: string }
        Returns: boolean
      }
      obs_archive_is_terminal: {
        Args: {
          p_lost: string
          p_purged: string
          p_received_at: string
          p_redo: string
          p_rows: number
        }
        Returns: boolean
      }
      obs_archive_item_advance: { Args: { p_site: string }; Returns: number }
      obs_archive_item_capture: {
        Args: {
          p_channel: string
          p_keys: string[]
          p_kind: string
          p_refs: string[]
          p_site: string
        }
        Returns: number
      }
      obs_archive_item_esperadas: {
        Args: {
          p_channel: string
          p_class: string
          p_keys: string[]
          p_kind: string
          p_month: string
          p_site: string
          p_table: string
          p_unit_rows: number
        }
        Returns: number
      }
      obs_archive_item_falta: { Args: { p_alvo: number }; Returns: string }
      obs_archive_m9_captura_presente: { Args: never; Returns: boolean }
      obs_archive_m9_ligado: { Args: { p_site: string }; Returns: boolean }
      obs_archive_m9_ligar: {
        Args: { p_ligar: boolean; p_site: string }
        Returns: boolean
      }
      obs_archive_m9_pronto: { Args: { p_site: string }; Returns: undefined }
      obs_archive_manifest_rows: {
        Args: { p_class: string; p_month: string; p_site: string }
        Returns: Json
      }
      obs_archive_marcar_rodado: {
        Args: {
          p_actor: string
          p_desfazer: boolean
          p_item_id: string
          p_site: string
        }
        Returns: Json
      }
      obs_archive_mark_purged: {
        Args: { p_actor: string; p_ref: string; p_site: string }
        Returns: number
      }
      obs_archive_mark_redo: {
        Args: { p_reason: string; p_unit: string }
        Returns: undefined
      }
      obs_archive_meses_devidos: {
        Args: { p_gravar: boolean; p_site: string }
        Returns: {
          classe: string
          margem: number
          mes: string
        }[]
      }
      obs_archive_month_files: {
        Args: { p_class: string; p_month: string; p_site: string }
        Returns: {
          arquivo_id: string
          b2_ok_at: string
          caminho: string
          channel_ref: string
          control_column: string
          file_bytes: number
          filho: string
          nas_attested_at: string
          received_at: string
          table_name: string
          tipo: string
          version: number
        }[]
      }
      obs_archive_month_green: {
        Args: {
          p_class: string
          p_month: string
          p_site: string
          p_table: string
        }
        Returns: boolean
      }
      obs_archive_nas_cobertura: {
        Args: { p_site: string }
        Returns: {
          arquivo_id: string
          b2_ok_at: string
          caminho: string
          canal: string
          classe: string
          coluna_controle: string
          descartado: boolean
          filho: string
          mes: string
          received_at: string
          reported_at: string
          tabela: string
          tipo: string
          versao: number
        }[]
      }
      obs_archive_online_since: {
        Args: { p_site: string }
        Returns: {
          class: string
          divergencia: boolean
          online_since: string
          table_name: string
        }[]
      }
      obs_archive_outros_sites_ok: {
        Args: {
          p_class: string
          p_month: string
          p_table: string
          p_tally: Json
        }
        Returns: boolean
      }
      obs_archive_owner_pending: { Args: { p_site?: string }; Returns: Json }
      obs_archive_pagina: { Args: { p_site: string }; Returns: Json }
      obs_archive_part_bounds: {
        Args: { p_mae: unknown; p_month: string }
        Returns: string
      }
      obs_archive_part_check: {
        Args: { p_mae: unknown; p_month: string }
        Returns: string
      }
      obs_archive_part_rel: {
        Args: { p_month: string; p_saida: boolean; p_table: string }
        Returns: unknown
      }
      obs_archive_pending_units: {
        Args: {
          p_channel?: string
          p_class: string
          p_month: string
          p_site: string
        }
        Returns: {
          faltando: string
          unidade: string
        }[]
      }
      obs_archive_piso_registro: { Args: never; Returns: string }
      obs_archive_plan: {
        Args: { p_completo: boolean; p_cursor: string; p_site: string }
        Returns: Json
      }
      obs_archive_plan_base: {
        Args: { p_completo: boolean; p_cursor: string; p_site: string }
        Returns: Json
      }
      obs_archive_pode_desligar: { Args: { p_site: string }; Returns: Json }
      obs_archive_pode_sair_em: {
        Args: { p_month: string; p_window: number }
        Returns: string
      }
      obs_archive_policy: {
        Args: never
        Returns: {
          auto_allowed: string
          class: string
          control_column: string
          exit_mode: string
          filho: string
          released: boolean
          seal_margin_days: number
          table_name: string
          wait_days: number
          window_months: number
        }[]
      }
      obs_archive_precheck_channels: {
        Args: {
          p_month: string
          p_only_stale?: boolean
          p_site: string
          p_table: string
        }
        Returns: string[]
      }
      obs_archive_precheck_unit: {
        Args: {
          p_channel: string
          p_month: string
          p_site: string
          p_table: string
        }
        Returns: Json
      }
      obs_archive_prefixos_ausentes: {
        Args: { p_origem: string; p_site: string }
        Returns: Json
      }
      obs_archive_reabrir: {
        Args: { p_linha: number; p_nivel: string }
        Returns: undefined
      }
      obs_archive_read_unit: {
        Args: {
          p_channel: string
          p_class: string
          p_limit: number
          p_month: string
          p_offset: number
          p_site: string
          p_table: string
        }
        Returns: {
          columns: Json
          control_sum: string
          first_key: string
          hash_conteudo: string
          last_key: string
          row_count: number
          rows: Json
          schema_fp: string
        }[]
      }
      obs_archive_reattach_month: {
        Args: {
          p_by: string
          p_dry_run?: boolean
          p_month: string
          p_site: string
          p_table: string
        }
        Returns: Json
      }
      obs_archive_receive: {
        Args: { p_items: Json; p_site: string }
        Returns: Json
      }
      obs_archive_recompute_nas: {
        Args: { p_class: string; p_month: string; p_site: string }
        Returns: undefined
      }
      obs_archive_record: {
        Args: { p_kind: string; p_payload: Json; p_site: string }
        Returns: Json
      }
      obs_archive_record_core: {
        Args: {
          p_kind: string
          p_origem: string
          p_payload: Json
          p_site: string
        }
        Returns: Json
      }
      obs_archive_record_manifest: {
        Args: {
          p_class: string
          p_json_bytes: number
          p_json_sha256: string
          p_list_bytes: number
          p_list_sha256: string
          p_month: string
          p_site: string
          p_versao: number
        }
        Returns: Json
      }
      obs_archive_record_restore: {
        Args: {
          p_by: string
          p_class: string
          p_diff: number
          p_month: string
          p_rows: number
          p_schema_fp: string
          p_site: string
          p_table: string
          p_units: number
        }
        Returns: Json
      }
      obs_archive_register: {
        Args: {
          p_batch: string
          p_channel: string
          p_rows: Json
          p_site: string
        }
        Returns: Json
      }
      obs_archive_registry: {
        Args: never
        Returns: {
          filter_sql: string
          order_sql: string
          period_sql: string
          sum_sql: string
          table_name: string
        }[]
      }
      obs_archive_removal_advance: {
        Args: { p_site: string }
        Returns: undefined
      }
      obs_archive_removal_blobs_done: {
        Args: { p_ref: string; p_site: string; p_urls: string[] }
        Returns: number
      }
      obs_archive_removal_open_rows: {
        Args: { p_channel: string; p_site: string }
        Returns: number
      }
      obs_archive_removed_channel_list: {
        Args: { p_site: string }
        Returns: Json
      }
      obs_archive_removed_channel_list_base: {
        Args: { p_site: string }
        Returns: Json
      }
      obs_archive_resumo_devido: {
        Args: {
          p_channel: string
          p_class: string
          p_month: string
          p_site: string
        }
        Returns: boolean
      }
      obs_archive_row_digest_rel: {
        Args: {
          p_channel: string
          p_class: string
          p_month: string
          p_rel: unknown
          p_site: string
          p_table: string
        }
        Returns: number
      }
      obs_archive_saida_era_corrida: {
        Args: {
          p_month: string
          p_rel: unknown
          p_saida: boolean
          p_table: string
        }
        Returns: boolean
      }
      obs_archive_saida_mudou: {
        Args: {
          p_class: string
          p_month: string
          p_quem: string
          p_site: string
          p_table: string
        }
        Returns: Json
      }
      obs_archive_saida_trava: {
        Args: { p_month: string; p_table: string }
        Returns: boolean
      }
      obs_archive_schema_fp: { Args: { p_rel: unknown }; Returns: string }
      obs_archive_seal: {
        Args: { p_class: string; p_month: string; p_site: string }
        Returns: number
      }
      obs_archive_summary_calc: {
        Args: {
          p_channel: string
          p_class: string
          p_hash: string
          p_month: string
          p_site: string
          p_table: string
          p_ver: string
        }
        Returns: Json
      }
      obs_archive_summary_rows: {
        Args: {
          p_channel: string
          p_class: string
          p_month: string
          p_site: string
        }
        Returns: Json
      }
      obs_archive_switch_counts: {
        Args: { p_class: string; p_site: string }
        Returns: Json
      }
      obs_archive_switch_sim_seen: {
        Args: { p_by: string; p_class: string; p_site: string }
        Returns: Json
      }
      obs_archive_table_exprs: {
        Args: { p_table: string }
        Returns: {
          day_expr: string
          measured: boolean
          ts_expr: string
          video_expr: string
        }[]
      }
      obs_archive_tally: {
        Args: {
          p_class: string
          p_month: string
          p_rel: unknown
          p_resumo?: boolean
          p_site: string
          p_table: string
        }
        Returns: Json
      }
      obs_archive_test_close: {
        Args: { p_by: string; p_site: string }
        Returns: Json
      }
      obs_archive_uncovered: { Args: never; Returns: string[] }
      obs_archive_unit_due: {
        Args: {
          p_channel: string
          p_class: string
          p_month: string
          p_site: string
          p_table: string
        }
        Returns: boolean
      }
      obs_archive_unit_part_info: {
        Args: {
          p_channel: string
          p_class: string
          p_month: string
          p_part: number
          p_site: string
          p_table: string
        }
        Returns: Json
      }
      obs_archive_unit_rehash: { Args: { p_unit: string }; Returns: Json }
      obs_archive_unit_source: {
        Args: { p_class: string; p_table: string }
        Returns: {
          control_expr: string
          from_where: string
          order_by: string
          rel: unknown
        }[]
      }
      obs_archive_unit_source_rel: {
        Args: { p_class: string; p_rel: unknown; p_table: string }
        Returns: {
          control_expr: string
          from_where: string
          order_by: string
          rel: unknown
        }[]
      }
      obs_archive_verify: {
        Args: { p_batch: string; p_channel: string; p_site: string }
        Returns: Json
      }
      obs_archive_vermelhos: { Args: { p_site: string }; Returns: string[] }
      obs_archive_vermelhos_remocao: {
        Args: { p_site: string }
        Returns: string[]
      }
      obs_archive_vermelhos_saida: {
        Args: { p_site: string }
        Returns: string[]
      }
      obs_archive_video_antigo_months: {
        Args: { p_ref_removido: string; p_site: string }
        Returns: number
      }
      obs_archive_vigia_remocao: { Args: { p_site: string }; Returns: Json }
      obs_db_size_record: { Args: { p_now?: string }; Returns: Json }
      obs_f1_video_compartilhado: {
        Args: { p_channel: string; p_site: string }
        Returns: undefined
      }
      obs_native_poda: {
        Args: { p_agora: string; p_lote: number }
        Returns: number
      }
      obs_nome_normalizado: { Args: { p_nome: string }; Returns: string }
      obs_partitions_ensure: {
        Args: { p_months_ahead?: number }
        Returns: {
          created: number
          last_month: string
          table_name: string
        }[]
      }
      obs_partitions_months_ahead: {
        Args: never
        Returns: {
          converted_at: string
          last_month: string
          months_ahead: number
          table_name: string
        }[]
      }
      obs_unarchived_blobs_done: {
        Args: { p_id: number; p_site: string; p_urls: string[] }
        Returns: number
      }
      obs_unarchived_watch_sweep: { Args: { p_agora: string }; Returns: number }
      ops_alert_claim: {
        Args: { p_key: string; p_min_interval?: string }
        Returns: boolean
      }
      org_role: { Args: { p_org_id: string }; Returns: string }
      org_role_for_user: {
        Args: { p_org_id: string; p_user_id: string }
        Returns: string
      }
      pg_typeof_citext_probe: { Args: never; Returns: string }
      pin_competitor_video: {
        Args: {
          p_limit: number
          p_pode_descongelar?: boolean
          p_site_id: string
          p_user_id: string
          p_video_id: string
        }
        Returns: Json
      }
      pin_weekly_pick: {
        Args: {
          p_channel_id: string
          p_duration_days: number
          p_site_id: string
          p_video_id: string
        }
        Returns: undefined
      }
      pin_working_today: {
        Args: { p_item_id: string; p_user_id: string }
        Returns: Json
      }
      purge_content_events: {
        Args: { p_older_than_days?: number }
        Returns: Json
      }
      purge_cron_runs: {
        Args: {
          p_dias?: number
          p_lote?: number
          p_max_lotes?: number
          p_now?: string
        }
        Returns: number
      }
      purge_deleted_user_audit: {
        Args: { p_user_id: string }
        Returns: undefined
      }
      purge_old_contact_submissions: {
        Args: { p_older_than_days?: number }
        Returns: number
      }
      purge_sent_emails: {
        Args: { p_older_than_days?: number }
        Returns: number
      }
      purge_used_dsar_tokens: {
        Args: { p_max_age_days?: number }
        Returns: number
      }
      reassign_authors: {
        Args: { p_from: string; p_to: string }
        Returns: undefined
      }
      reassign_content: {
        Args: { p_from_user: string; p_site_id: string; p_to_user: string }
        Returns: number
      }
      record_password_reset_attempt: {
        Args: { p_email: string; p_ip?: string }
        Returns: boolean
      }
      refresh_fan_scores: { Args: never; Returns: undefined }
      refresh_newsletter_stats: { Args: never; Returns: number }
      restore_playlist_snapshot: {
        Args: { p_mode?: string; p_playlist_id: string; p_snapshot_id: string }
        Returns: number
      }
      save_research_foco_full: {
        Args: {
          p_activate?: boolean
          p_description: string
          p_foco_id: string
          p_horizon?: string
          p_item_ids?: string[]
          p_item_notes?: Json
          p_metric?: string
          p_rationale?: string
          p_site_id: string
          p_state?: string
          p_theme_ids?: string[]
          p_title: string
          p_window_label?: string
        }
        Returns: {
          active: boolean
          author: string
          created_at: string
          description: string | null
          ended_at: string | null
          horizon: string
          id: string
          metric: string | null
          rationale: string | null
          site_id: string
          started_at: string | null
          state: string
          title: string
          updated_at: string
          window_label: string | null
        }
        SetofOptions: {
          from: "*"
          to: "research_focos"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_audit_context: {
        Args: { p_ip: string; p_user_agent: string }
        Returns: undefined
      }
      shift_link_in_bio_positions: {
        Args: { p_min_position?: number; p_site_id: string }
        Returns: undefined
      }
      show_limit: { Args: never; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      site_visible: { Args: { p_site_id: string }; Returns: boolean }
      social_publish_fair_batch: {
        Args: { batch_size?: number; window_end: string }
        Returns: {
          caption_overrides: Json | null
          caption_template: string | null
          content: Json
          created_at: string | null
          created_by: string | null
          graduated_at: string | null
          id: string
          idempotency_key: string | null
          link_in_bio_updated: boolean | null
          origin: string
          pipeline_snapshot: Json | null
          pipeline_steps: Json
          published_at: string | null
          queue_position: number | null
          scheduled_at: string | null
          short_link_id: string | null
          site_id: string
          source_content_id: string | null
          source_content_type: string | null
          source_locale: string | null
          source_pipeline_id: string | null
          status: string
          story_slides: Json | null
          template_id: string | null
          type: string
          updated_at: string | null
          user_timezone: string
        }[]
        SetofOptions: {
          from: "*"
          to: "social_posts"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      swap_slot_edition: {
        Args: {
          p_new_edition_id: string
          p_slot_date: string
          p_type_id: string
        }
        Returns: Json
      }
      unpin_weekly_pick: {
        Args: { p_channel_id: string; p_site_id: string }
        Returns: undefined
      }
      unpin_working_today: {
        Args: { p_item_id: string; p_user_id: string }
        Returns: Json
      }
      unsubscribe_via_token: { Args: { p_token_hash: string }; Returns: Json }
      update_campaign_atomic: {
        Args: { p_campaign_id: string; p_patch: Json; p_translations: Json }
        Returns: {
          created_at: string
          created_by: string | null
          form_fields: Json
          id: string
          interest: string
          link_group_id: string | null
          locale: string
          owner_user_id: string | null
          pdf_storage_path: string | null
          published_at: string | null
          scheduled_for: string | null
          site_id: string | null
          social_config: Json | null
          status: Database["public"]["Enums"]["post_status"]
          updated_at: string
          updated_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "campaigns"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_pipeline_step: {
        Args: { p_patch: Json; p_post_id: string; p_step_name: string }
        Returns: undefined
      }
      upsert_linktree_daily_metrics: {
        Args: { p_rows: Json }
        Returns: undefined
      }
      user_accessible_sites: {
        Args: never
        Returns: {
          is_master_ring: boolean
          org_id: string
          org_name: string
          primary_domain: string
          site_id: string
          site_name: string
          site_slug: string
          user_role: string
        }[]
      }
      user_exists_by_email: { Args: { p_email: string }; Returns: boolean }
      user_role: { Args: never; Returns: string }
      utc_date: { Args: { ts: string }; Returns: string }
      waitlist_detail_counts: {
        Args: { p_site_id: string; p_waitlist_id: string }
        Returns: Json
      }
      waitlist_erase_by_email:
        | { Args: { p_email: string; p_site_id: string }; Returns: number }
        | {
            Args: {
              p_email: string
              p_ip: unknown
              p_site_id: string
              p_user_agent: string
            }
            Returns: number
          }
      waitlist_rate_check: {
        Args: { p_email: string; p_ip: string; p_site_id: string }
        Returns: boolean
      }
      waitlist_retention_sweep: { Args: { p_site_id: string }; Returns: number }
      waitlist_signup: {
        Args: {
          p_consent_text_snapshot: string
          p_consent_version: string
          p_email: string
          p_ip: unknown
          p_locale: string
          p_site_id: string
          p_slug: string
          p_source_surface: string
          p_user_agent: string
        }
        Returns: Json
      }
      waitlist_signup_counts: {
        Args: { p_site_id: string }
        Returns: {
          pending: number
          suppressed: number
          waitlist_id: string
        }[]
      }
      youtube_channel_removal_impact: {
        Args: { p_channel_id: string; p_site_id: string }
        Returns: Json
      }
      youtube_channel_remove: {
        Args: {
          p_channel_id: string
          p_confirm_slug: string
          p_site_id: string
        }
        Returns: Json
      }
      youtube_channel_slug_base: { Args: { p_handle: string }; Returns: string }
      youtube_channel_slug_pick: {
        Args: { p_exclude_id?: string; p_handle: string; p_site_id: string }
        Returns: string
      }
      youtube_quota_add: {
        Args: {
          p_add?: Json
          p_day: string
          p_max?: Json
          p_site_id: string
          p_units: number
        }
        Returns: number
      }
      youtube_showcase_set: {
        Args: {
          p_actor: string
          p_channel_id: string
          p_locale: string
          p_site_id: string
        }
        Returns: undefined
      }
      youtube_videos_privacy_apply: {
        Args: { p_rows: Json; p_site_id: string }
        Returns: number
      }
      yt_own_attempt_record: {
        Args: {
          p_channel_id?: string
          p_error?: string
          p_http_status?: number
          p_kind: string
          p_outcome: string
          p_scope_id: string
          p_scope_type: string
          p_site_id: string
        }
        Returns: number
      }
      yt_own_channel_state_record: { Args: { p_rows: Json }; Returns: number }
      yt_own_collection_attempts_purge: {
        Args: {
          p_dias?: number
          p_lote?: number
          p_max_lotes?: number
          p_now?: string
        }
        Returns: number
      }
      yt_own_daily_apply: {
        Args: {
          p_days_returned: string[]
          p_ids: Json
          p_rows: Json
          p_sets: string[]
          p_video: string
        }
        Returns: Json
      }
      yt_own_dim_apply: {
        Args: {
          p_channel: string
          p_from: string
          p_kind: string
          p_rows: Json
          p_site: string
          p_to: string
          p_video: string
          p_video_id: string
        }
        Returns: Json
      }
      yt_own_dim_cover_idle: {
        Args: {
          p_channel: string
          p_inicio: string
          p_janela: string
          p_to: string
        }
        Returns: Json
      }
      yt_own_dim_coverage_extend: {
        Args: {
          p_channel: string
          p_from: string
          p_set: string
          p_site: string
          p_source: string
          p_to: string
          p_video: string
          p_video_id: string
        }
        Returns: undefined
      }
      yt_own_dim_prova: {
        Args: { p_desde: string; p_hoje: string; p_site: string }
        Returns: Json
      }
      yt_own_meta_cover: {
        Args: {
          p_channel_id: string
          p_compactar: boolean
          p_day: string
          p_site_id: string
        }
        Returns: Json
      }
      yt_own_meta_cover_set: {
        Args: {
          p_at: string
          p_channel_id: string
          p_days: string[]
          p_set: string
          p_site_id: string
          p_video: string
          p_video_uuid: string
        }
        Returns: number
      }
      yt_own_meta_linhas_do_meio: {
        Args: { p_channel_id: string; p_day: string; p_site_id: string }
        Returns: {
          coberta: boolean
          day_pt: string
          derivada: boolean
          tem_dhash: boolean
          youtube_video_id: string
        }[]
      }
      yt_own_meta_prova: {
        Args: { p_channel_id: string; p_day: string; p_site_id: string }
        Returns: Json
      }
      yt_own_reach_apply: { Args: { p_rows: Json }; Returns: number }
      yt_own_reach_dim_apply: {
        Args: { p_report_id: string; p_rows: Json; p_unmatched: Json }
        Returns: Json
      }
      yt_own_retention_facts: {
        Args: { p_channel_id: string; p_hoje_utc?: string }
        Returns: Json
      }
      yt_own_traffic_detail_apply: {
        Args: { p_report_id: string; p_rows: Json; p_unmatched: Json }
        Returns: Json
      }
      yt_own_versions_apply_day: {
        Args: {
          p_channel_id: string
          p_day: string
          p_open: Json
          p_site_id: string
          p_touch: Json
        }
        Returns: Json
      }
      yt_own_versions_prova: {
        Args: { p_ontem: string; p_site_id: string }
        Returns: Json
      }
      yt_own_versions_seed_pre: {
        Args: { p_channel_id: string; p_rows: Json; p_site_id: string }
        Returns: Json
      }
      yt_own_video_state_record: { Args: { p_rows: Json }; Returns: number }
      yt_reporting_blobs_purge: {
        Args: { p_sem_normalizador: string[] }
        Returns: number
      }
      yt_reporting_guarda_conferir: {
        Args: never
        Returns: {
          baixados: number
          baixados_sem_bruto: number
          brutos: number
          brutos_sem_baixado: number
          perdas_reconhecidas: number
        }[]
      }
      yt_watch_conciliar: {
        Args: { p_agora: string; p_candidatos: Json }
        Returns: Json
      }
      yt_watch_gravar_disparo: { Args: { p: Json }; Returns: Json }
      yt_watch_poda: {
        Args: { p_agora: string; p_lote: number }
        Returns: Json
      }
      yt_watch_prova: {
        Args: {
          p_agora: string
          p_candidatos_esperados: number
          p_coleta_ligada: boolean
        }
        Returns: Json
      }
      yt_watch_reter: {
        Args: { p_ate: string; p_site: string; p_video: string }
        Returns: number
      }
      yt_watch_titulos_ok: { Args: { j: Json }; Returns: boolean }
    }
    Enums: {
      email_provider: "brevo" | "resend" | "ses"
      link_source_type:
        | "manual"
        | "campaign"
        | "newsletter"
        | "blog"
        | "social"
        | "print"
        | "ab_test"
      media_usage_resource:
        | "blog_post"
        | "blog_translation"
        | "newsletter_type"
        | "newsletter_edition"
        | "campaign_translation"
        | "author"
        | "site"
        | "ad_campaign"
        | "ad_placeholder"
        | "ad_slot_creative"
        | "tracked_link"
      post_status:
        | "idea"
        | "draft"
        | "ready"
        | "queued"
        | "scheduled"
        | "pending_review"
        | "published"
        | "archived"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      email_provider: ["brevo", "resend", "ses"],
      link_source_type: [
        "manual",
        "campaign",
        "newsletter",
        "blog",
        "social",
        "print",
        "ab_test",
      ],
      media_usage_resource: [
        "blog_post",
        "blog_translation",
        "newsletter_type",
        "newsletter_edition",
        "campaign_translation",
        "author",
        "site",
        "ad_campaign",
        "ad_placeholder",
        "ad_slot_creative",
        "tracked_link",
      ],
      post_status: [
        "idea",
        "draft",
        "ready",
        "queued",
        "scheduled",
        "pending_review",
        "published",
        "archived",
      ],
    },
  },
} as const
