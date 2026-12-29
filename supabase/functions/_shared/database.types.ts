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
  bre: {
    Tables: {
      agenda_configs: {
        Row: {
          capacity_per_slot: number
          created_at: string
          duration_minutes: number
          notes: string | null
          project_id: string
          start_interval_minutes: number
          timezone: string
          updated_at: string
          updated_by: string | null
          weekly_hours: Json
        }
        Insert: {
          capacity_per_slot: number
          created_at?: string
          duration_minutes: number
          notes?: string | null
          project_id: string
          start_interval_minutes: number
          timezone?: string
          updated_at?: string
          updated_by?: string | null
          weekly_hours?: Json
        }
        Update: {
          capacity_per_slot?: number
          created_at?: string
          duration_minutes?: number
          notes?: string | null
          project_id?: string
          start_interval_minutes?: number
          timezone?: string
          updated_at?: string
          updated_by?: string | null
          weekly_hours?: Json
        }
        Relationships: [
          {
            foreignKeyName: "agenda_configs_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: true
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_runs: {
        Row: {
          completed_at: string | null
          created_at: string
          error_message: string | null
          id: string
          input_hash: string | null
          model: string
          output_payload: Json | null
          project_id: string
          purpose: string
          scrape_run_id: string | null
          status: string
        }
        Insert: {
          completed_at?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          input_hash?: string | null
          model: string
          output_payload?: Json | null
          project_id: string
          purpose: string
          scrape_run_id?: string | null
          status: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          input_hash?: string | null
          model?: string
          output_payload?: Json | null
          project_id?: string
          purpose?: string
          scrape_run_id?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_runs_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_runs_scrape_run_id_fkey"
            columns: ["scrape_run_id"]
            isOneToOne: false
            referencedRelation: "scrape_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          actor_type: string
          created_at: string
          entity_id: string | null
          entity_type: string
          id: number
          payload: Json
          project_id: string | null
        }
        Insert: {
          action: string
          actor_id?: string | null
          actor_type: string
          created_at?: string
          entity_id?: string | null
          entity_type: string
          id?: never
          payload?: Json
          project_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_type?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: never
          payload?: Json
          project_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      catalog_chunks: {
        Row: {
          catalog_item_id: string | null
          char_count: number
          chunk_index: number
          content: string
          content_hash: string
          created_at: string
          document_id: string | null
          embedding: string | null
          embedding_model: string
          heading: string | null
          id: string
          page_from: number | null
          page_to: number | null
          project_id: string
          source_kind: string
        }
        Insert: {
          catalog_item_id?: string | null
          char_count?: number
          chunk_index?: number
          content: string
          content_hash: string
          created_at?: string
          document_id?: string | null
          embedding?: string | null
          embedding_model?: string
          heading?: string | null
          id?: string
          page_from?: number | null
          page_to?: number | null
          project_id: string
          source_kind: string
        }
        Update: {
          catalog_item_id?: string | null
          char_count?: number
          chunk_index?: number
          content?: string
          content_hash?: string
          created_at?: string
          document_id?: string | null
          embedding?: string | null
          embedding_model?: string
          heading?: string | null
          id?: string
          page_from?: number | null
          page_to?: number | null
          project_id?: string
          source_kind?: string
        }
        Relationships: [
          {
            foreignKeyName: "catalog_chunks_catalog_item_id_fkey"
            columns: ["catalog_item_id"]
            isOneToOne: false
            referencedRelation: "catalog_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_chunks_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "catalog_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_chunks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      catalog_documents: {
        Row: {
          checksum: string | null
          chunk_count: number
          content_type: string
          created_at: string
          error_code: string | null
          error_message: string | null
          file_name: string
          id: string
          indexed_at: string | null
          ingestion_run_id: string | null
          page_count: number | null
          project_id: string
          size_bytes: number
          status: string
          storage_bucket: string
          storage_path: string
          updated_at: string
          uploaded_by: string | null
        }
        Insert: {
          checksum?: string | null
          chunk_count?: number
          content_type: string
          created_at?: string
          error_code?: string | null
          error_message?: string | null
          file_name: string
          id?: string
          indexed_at?: string | null
          ingestion_run_id?: string | null
          page_count?: number | null
          project_id: string
          size_bytes: number
          status?: string
          storage_bucket?: string
          storage_path: string
          updated_at?: string
          uploaded_by?: string | null
        }
        Update: {
          checksum?: string | null
          chunk_count?: number
          content_type?: string
          created_at?: string
          error_code?: string | null
          error_message?: string | null
          file_name?: string
          id?: string
          indexed_at?: string | null
          ingestion_run_id?: string | null
          page_count?: number | null
          project_id?: string
          size_bytes?: number
          status?: string
          storage_bucket?: string
          storage_path?: string
          updated_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "catalog_documents_ingestion_run_id_fkey"
            columns: ["ingestion_run_id"]
            isOneToOne: false
            referencedRelation: "catalog_ingestion_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_documents_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      catalog_ingestion_runs: {
        Row: {
          chunks_indexed: number
          created_at: string
          documents_completed: number
          documents_total: number
          error_summary: Json
          finished_at: string | null
          id: string
          idempotency_key: string | null
          project_id: string
          started_at: string | null
          status: string
          trigger_source: string
        }
        Insert: {
          chunks_indexed?: number
          created_at?: string
          documents_completed?: number
          documents_total?: number
          error_summary?: Json
          finished_at?: string | null
          id?: string
          idempotency_key?: string | null
          project_id: string
          started_at?: string | null
          status?: string
          trigger_source: string
        }
        Update: {
          chunks_indexed?: number
          created_at?: string
          documents_completed?: number
          documents_total?: number
          error_summary?: Json
          finished_at?: string | null
          id?: string
          idempotency_key?: string | null
          project_id?: string
          started_at?: string | null
          status?: string
          trigger_source?: string
        }
        Relationships: [
          {
            foreignKeyName: "catalog_ingestion_runs_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      catalog_items: {
        Row: {
          attributes: Json
          category: string | null
          created_at: string
          description: string | null
          display_order: number
          id: string
          is_active: boolean
          kind: string
          name: string
          price_amount: number | null
          price_amount_max: number | null
          price_currency: string | null
          price_note: string | null
          project_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          attributes?: Json
          category?: string | null
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          is_active?: boolean
          kind: string
          name: string
          price_amount?: number | null
          price_amount_max?: number | null
          price_currency?: string | null
          price_note?: string | null
          project_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          attributes?: Json
          category?: string | null
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          is_active?: boolean
          kind?: string
          name?: string
          price_amount?: number | null
          price_amount_max?: number | null
          price_currency?: string | null
          price_note?: string | null
          project_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "catalog_items_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      context_fields: {
        Row: {
          alternatives: Json
          category: string
          confidence: string | null
          contradiction: boolean
          created_at: string
          field_key: string
          id: string
          origin: string
          project_id: string
          required_for_base: boolean
          status: string
          updated_at: string
          updated_by: string | null
          value: Json | null
        }
        Insert: {
          alternatives?: Json
          category: string
          confidence?: string | null
          contradiction?: boolean
          created_at?: string
          field_key: string
          id?: string
          origin: string
          project_id: string
          required_for_base?: boolean
          status: string
          updated_at?: string
          updated_by?: string | null
          value?: Json | null
        }
        Update: {
          alternatives?: Json
          category?: string
          confidence?: string | null
          contradiction?: boolean
          created_at?: string
          field_key?: string
          id?: string
          origin?: string
          project_id?: string
          required_for_base?: boolean
          status?: string
          updated_at?: string
          updated_by?: string | null
          value?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "context_fields_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      field_evidence: {
        Row: {
          captured_at: string
          content_hash: string
          context_field_id: string
          created_at: string
          id: string
          original_text: string
          source_id: string | null
          source_type: string
          url: string
        }
        Insert: {
          captured_at: string
          content_hash: string
          context_field_id: string
          created_at?: string
          id?: string
          original_text: string
          source_id?: string | null
          source_type: string
          url: string
        }
        Update: {
          captured_at?: string
          content_hash?: string
          context_field_id?: string
          created_at?: string
          id?: string
          original_text?: string
          source_id?: string | null
          source_type?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "field_evidence_context_field_id_fkey"
            columns: ["context_field_id"]
            isOneToOne: false
            referencedRelation: "context_fields"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "field_evidence_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
        ]
      }
      filter_rules: {
        Row: {
          created_at: string
          display_order: number
          gate_type: string
          id: string
          metadata: Json
          placement: string
          project_id: string
          question: string
          reason: string | null
          rule_key: string
        }
        Insert: {
          created_at?: string
          display_order?: number
          gate_type: string
          id?: string
          metadata?: Json
          placement: string
          project_id: string
          question: string
          reason?: string | null
          rule_key: string
        }
        Update: {
          created_at?: string
          display_order?: number
          gate_type?: string
          id?: string
          metadata?: Json
          placement?: string
          project_id?: string
          question?: string
          reason?: string | null
          rule_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "filter_rules_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_capture_fields: {
        Row: {
          blocks_early_flow: boolean
          capture_timing: string
          choice_options: Json
          condition_capture_variable: string | null
          condition_exit_refs: Json
          condition_values: Json
          created_at: string
          custom_key: string | null
          display_order: number
          enabled: boolean
          field_key: string
          general_scope: string
          id: string
          is_sensitive: boolean
          label: string
          project_id: string
          reason: string | null
          required: boolean
          updated_at: string
          updated_by: string | null
          value_type: string
        }
        Insert: {
          blocks_early_flow?: boolean
          capture_timing?: string
          choice_options?: Json
          condition_capture_variable?: string | null
          condition_exit_refs?: Json
          condition_values?: Json
          created_at?: string
          custom_key?: string | null
          display_order?: number
          enabled?: boolean
          field_key: string
          general_scope?: string
          id?: string
          is_sensitive?: boolean
          label: string
          project_id: string
          reason?: string | null
          required?: boolean
          updated_at?: string
          updated_by?: string | null
          value_type?: string
        }
        Update: {
          blocks_early_flow?: boolean
          capture_timing?: string
          choice_options?: Json
          condition_capture_variable?: string | null
          condition_exit_refs?: Json
          condition_values?: Json
          created_at?: string
          custom_key?: string | null
          display_order?: number
          enabled?: boolean
          field_key?: string
          general_scope?: string
          id?: string
          is_sensitive?: boolean
          label?: string
          project_id?: string
          reason?: string | null
          required?: boolean
          updated_at?: string
          updated_by?: string | null
          value_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_capture_fields_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      locations: {
        Row: {
          address: string
          appointment_timezone: string | null
          created_at: string
          display_order: number
          google_maps_url: string | null
          hours: string
          id: string
          location_status: string
          name: string
          project_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          address: string
          appointment_timezone?: string | null
          created_at?: string
          display_order?: number
          google_maps_url?: string | null
          hours: string
          id?: string
          location_status?: string
          name: string
          project_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          address?: string
          appointment_timezone?: string | null
          created_at?: string
          display_order?: number
          google_maps_url?: string | null
          hours?: string
          id?: string
          location_status?: string
          name?: string
          project_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "locations_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      lopdp_config: {
        Row: {
          country: string | null
          created_at: string
          legal_text: string
          placement_option: number
          project_id: string
          status: string
          updated_at: string
        }
        Insert: {
          country?: string | null
          created_at?: string
          legal_text: string
          placement_option: number
          project_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          country?: string | null
          created_at?: string
          legal_text?: string
          placement_option?: number
          project_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lopdp_config_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: true
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      matcher_versions: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          labels: Json
          matcher_code: string
          matcher_config: Json
          project_id: string
          published_at: string | null
          published_by: string | null
          status: string
          version_number: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          labels: Json
          matcher_code: string
          matcher_config: Json
          project_id: string
          published_at?: string | null
          published_by?: string | null
          status?: string
          version_number: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          labels?: Json
          matcher_code?: string
          matcher_config?: Json
          project_id?: string
          published_at?: string | null
          published_by?: string | null
          status?: string
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "matcher_versions_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      onboarding_coordination_requests: {
        Row: {
          consent_at: string
          contact_method: string
          email: string | null
          organization_id: string
          phone_country_code: string | null
          phone_number: string | null
          project_id: string
          requested_at: string
          requested_by: string | null
          updated_at: string
        }
        Insert: {
          consent_at: string
          contact_method: string
          email?: string | null
          organization_id: string
          phone_country_code?: string | null
          phone_number?: string | null
          project_id: string
          requested_at?: string
          requested_by?: string | null
          updated_at?: string
        }
        Update: {
          consent_at?: string
          contact_method?: string
          email?: string | null
          organization_id?: string
          phone_country_code?: string | null
          phone_number?: string | null
          project_id?: string
          requested_at?: string
          requested_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "onboarding_coordination_requests_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: true
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      operational_objectives: {
        Row: {
          calendar_email: string | null
          created_at: string
          location_term: string | null
          meet_status: string
          meeting_setup_fee_usd: number | null
          objective: string
          project_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          calendar_email?: string | null
          created_at?: string
          location_term?: string | null
          meet_status?: string
          meeting_setup_fee_usd?: number | null
          objective: string
          project_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          calendar_email?: string | null
          created_at?: string
          location_term?: string | null
          meet_status?: string
          meeting_setup_fee_usd?: number | null
          objective?: string
          project_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "operational_objectives_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: true
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_members: {
        Row: {
          created_at: string
          member_role: string
          project_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          member_role: string
          project_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          member_role?: string
          project_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_members_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          bot_enabled: boolean
          completed_at: string | null
          completion_payload: Json | null
          created_at: string
          created_by: string
          current_step: string
          id: string
          name: string
          operational_completed_at: string | null
          operational_completion_payload: Json | null
          organization_id: string | null
          response_wait_seconds: number
          status: string
          updated_at: string
        }
        Insert: {
          bot_enabled?: boolean
          completed_at?: string | null
          completion_payload?: Json | null
          created_at?: string
          created_by: string
          current_step?: string
          id?: string
          name: string
          operational_completed_at?: string | null
          operational_completion_payload?: Json | null
          organization_id?: string | null
          response_wait_seconds?: number
          status?: string
          updated_at?: string
        }
        Update: {
          bot_enabled?: boolean
          completed_at?: string | null
          completion_payload?: Json | null
          created_at?: string
          created_by?: string
          current_step?: string
          id?: string
          name?: string
          operational_completed_at?: string | null
          operational_completion_payload?: Json | null
          organization_id?: string | null
          response_wait_seconds?: number
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      prompt_blocks: {
        Row: {
          block_key: string
          content: string
          created_at: string
          id: string
          metadata: Json
          project_id: string
          prompt_version_id: string
        }
        Insert: {
          block_key: string
          content: string
          created_at?: string
          id?: string
          metadata?: Json
          project_id: string
          prompt_version_id: string
        }
        Update: {
          block_key?: string
          content?: string
          created_at?: string
          id?: string
          metadata?: Json
          project_id?: string
          prompt_version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "prompt_blocks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prompt_blocks_prompt_version_id_fkey"
            columns: ["prompt_version_id"]
            isOneToOne: false
            referencedRelation: "prompt_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      prompt_versions: {
        Row: {
          compiled_prompt: string
          created_at: string
          created_by: string | null
          id: string
          input_snapshot: Json
          lead_fields_snapshot: Json | null
          project_id: string
          published_at: string | null
          published_by: string | null
          qualifying_tree_snapshot: Json | null
          source: string
          status: string
          version_number: number
        }
        Insert: {
          compiled_prompt: string
          created_at?: string
          created_by?: string | null
          id?: string
          input_snapshot?: Json
          lead_fields_snapshot?: Json | null
          project_id: string
          published_at?: string | null
          published_by?: string | null
          qualifying_tree_snapshot?: Json | null
          source?: string
          status?: string
          version_number: number
        }
        Update: {
          compiled_prompt?: string
          created_at?: string
          created_by?: string | null
          id?: string
          input_snapshot?: Json
          lead_fields_snapshot?: Json | null
          project_id?: string
          published_at?: string | null
          published_by?: string | null
          qualifying_tree_snapshot?: Json | null
          source?: string
          status?: string
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "prompt_versions_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      qualifying_config: {
        Row: {
          archived_flow: Json | null
          ask_all_questions: boolean
          created_at: string
          enabled: boolean
          max_questions_per_conversation: number
          offer_contact_enabled: boolean
          offer_contact_moment: string
          offer_contact_text: string | null
          project_id: string
          split_lead_request: boolean
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          archived_flow?: Json | null
          ask_all_questions?: boolean
          created_at?: string
          enabled?: boolean
          max_questions_per_conversation?: number
          offer_contact_enabled?: boolean
          offer_contact_moment?: string
          offer_contact_text?: string | null
          project_id: string
          split_lead_request?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          archived_flow?: Json | null
          ask_all_questions?: boolean
          created_at?: string
          enabled?: boolean
          max_questions_per_conversation?: number
          offer_contact_enabled?: boolean
          offer_contact_moment?: string
          offer_contact_text?: string | null
          project_id?: string
          split_lead_request?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "qualifying_config_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: true
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      qualifying_options: {
        Row: {
          aliases: string[]
          capture_value: string | null
          capture_variable: string | null
          collect_data_before_handoff: boolean
          created_at: string
          display_order: number
          handoff_field_keys: string[] | null
          id: string
          is_location: boolean
          label: string
          location_address: string | null
          location_maps_url: string | null
          location_name: string | null
          location_references: string | null
          location_weekly_hours: Json | null
          next_question_id: string | null
          option_key: string
          outcome: string
          project_id: string
          question_id: string
          related_product_name: string | null
          updated_at: string
        }
        Insert: {
          aliases?: string[]
          capture_value?: string | null
          capture_variable?: string | null
          collect_data_before_handoff?: boolean
          created_at?: string
          display_order?: number
          handoff_field_keys?: string[] | null
          id?: string
          is_location?: boolean
          label: string
          location_address?: string | null
          location_maps_url?: string | null
          location_name?: string | null
          location_references?: string | null
          location_weekly_hours?: Json | null
          next_question_id?: string | null
          option_key: string
          outcome?: string
          project_id: string
          question_id: string
          related_product_name?: string | null
          updated_at?: string
        }
        Update: {
          aliases?: string[]
          capture_value?: string | null
          capture_variable?: string | null
          collect_data_before_handoff?: boolean
          created_at?: string
          display_order?: number
          handoff_field_keys?: string[] | null
          id?: string
          is_location?: boolean
          label?: string
          location_address?: string | null
          location_maps_url?: string | null
          location_name?: string | null
          location_references?: string | null
          location_weekly_hours?: Json | null
          next_question_id?: string | null
          option_key?: string
          outcome?: string
          project_id?: string
          question_id?: string
          related_product_name?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "qualifying_options_next_question_id_fkey"
            columns: ["next_question_id"]
            isOneToOne: false
            referencedRelation: "qualifying_questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "qualifying_options_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "qualifying_options_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "qualifying_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      qualifying_questions: {
        Row: {
          answer_kind: string
          capture_variable: string | null
          completion_collect_data: boolean
          completion_handoff_field_keys: string[] | null
          completion_outcome: string | null
          completion_related_product_name: string | null
          created_at: string
          display_order: number
          fallback_collect_data: boolean
          fallback_handoff_field_keys: string[] | null
          fallback_outcome: string | null
          fallback_question_id: string | null
          fallback_related_product_name: string | null
          help_text: string | null
          id: string
          is_required: boolean
          is_root: boolean
          next_question_id: string | null
          node_key: string
          project_id: string
          question: string
          updated_at: string
        }
        Insert: {
          answer_kind?: string
          capture_variable?: string | null
          completion_collect_data?: boolean
          completion_handoff_field_keys?: string[] | null
          completion_outcome?: string | null
          completion_related_product_name?: string | null
          created_at?: string
          display_order?: number
          fallback_collect_data?: boolean
          fallback_handoff_field_keys?: string[] | null
          fallback_outcome?: string | null
          fallback_question_id?: string | null
          fallback_related_product_name?: string | null
          help_text?: string | null
          id?: string
          is_required?: boolean
          is_root?: boolean
          next_question_id?: string | null
          node_key: string
          project_id: string
          question: string
          updated_at?: string
        }
        Update: {
          answer_kind?: string
          capture_variable?: string | null
          completion_collect_data?: boolean
          completion_handoff_field_keys?: string[] | null
          completion_outcome?: string | null
          completion_related_product_name?: string | null
          created_at?: string
          display_order?: number
          fallback_collect_data?: boolean
          fallback_handoff_field_keys?: string[] | null
          fallback_outcome?: string | null
          fallback_question_id?: string | null
          fallback_related_product_name?: string | null
          help_text?: string | null
          id?: string
          is_required?: boolean
          is_root?: boolean
          next_question_id?: string | null
          node_key?: string
          project_id?: string
          question?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "qualifying_questions_fallback_question_id_fkey"
            columns: ["fallback_question_id"]
            isOneToOne: false
            referencedRelation: "qualifying_questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "qualifying_questions_next_question_id_fkey"
            columns: ["next_question_id"]
            isOneToOne: false
            referencedRelation: "qualifying_questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "qualifying_questions_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      scrape_runs: {
        Row: {
          created_at: string
          error_summary: Json
          finished_at: string | null
          id: string
          idempotency_key: string
          pages_processed: number
          project_id: string
          sources_completed: number
          sources_total: number
          started_at: string | null
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          error_summary?: Json
          finished_at?: string | null
          id?: string
          idempotency_key: string
          pages_processed?: number
          project_id: string
          sources_completed?: number
          sources_total?: number
          started_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          error_summary?: Json
          finished_at?: string | null
          id?: string
          idempotency_key?: string
          pages_processed?: number
          project_id?: string
          sources_completed?: number
          sources_total?: number
          started_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "scrape_runs_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      scrape_source_runs: {
        Row: {
          attempt: number
          created_at: string
          error_code: string | null
          error_message: string | null
          finished_at: string | null
          id: string
          pages_processed: number
          run_id: string
          source_id: string
          started_at: string | null
          status: string
          updated_at: string
        }
        Insert: {
          attempt?: number
          created_at?: string
          error_code?: string | null
          error_message?: string | null
          finished_at?: string | null
          id?: string
          pages_processed?: number
          run_id: string
          source_id: string
          started_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          attempt?: number
          created_at?: string
          error_code?: string | null
          error_message?: string | null
          finished_at?: string | null
          id?: string
          pages_processed?: number
          run_id?: string
          source_id?: string
          started_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "scrape_source_runs_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "scrape_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scrape_source_runs_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
        ]
      }
      section_answers: {
        Row: {
          answer_status: string
          answered_by: string
          created_at: string
          field_key: string
          id: string
          project_id: string
          section_key: string
          updated_at: string
          value: Json
        }
        Insert: {
          answer_status?: string
          answered_by: string
          created_at?: string
          field_key: string
          id?: string
          project_id: string
          section_key: string
          updated_at?: string
          value: Json
        }
        Update: {
          answer_status?: string
          answered_by?: string
          created_at?: string
          field_key?: string
          id?: string
          project_id?: string
          section_key?: string
          updated_at?: string
          value?: Json
        }
        Relationships: [
          {
            foreignKeyName: "section_answers_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      service_hours: {
        Row: {
          created_at: string
          friday_enabled: boolean
          friday_end: string
          friday_start: string
          monday_enabled: boolean
          monday_end: string
          monday_start: string
          project_id: string
          saturday_enabled: boolean
          saturday_end: string | null
          saturday_start: string | null
          sunday_enabled: boolean
          sunday_end: string | null
          sunday_start: string | null
          thursday_enabled: boolean
          thursday_end: string
          thursday_start: string
          timezone: string
          tuesday_enabled: boolean
          tuesday_end: string
          tuesday_start: string
          updated_at: string
          updated_by: string | null
          wednesday_enabled: boolean
          wednesday_end: string
          wednesday_start: string
          weekday_enabled: boolean
          weekday_end: string
          weekday_start: string
        }
        Insert: {
          created_at?: string
          friday_enabled?: boolean
          friday_end?: string
          friday_start?: string
          monday_enabled?: boolean
          monday_end?: string
          monday_start?: string
          project_id: string
          saturday_enabled?: boolean
          saturday_end?: string | null
          saturday_start?: string | null
          sunday_enabled?: boolean
          sunday_end?: string | null
          sunday_start?: string | null
          thursday_enabled?: boolean
          thursday_end?: string
          thursday_start?: string
          timezone?: string
          tuesday_enabled?: boolean
          tuesday_end?: string
          tuesday_start?: string
          updated_at?: string
          updated_by?: string | null
          wednesday_enabled?: boolean
          wednesday_end?: string
          wednesday_start?: string
          weekday_enabled?: boolean
          weekday_end?: string
          weekday_start?: string
        }
        Update: {
          created_at?: string
          friday_enabled?: boolean
          friday_end?: string
          friday_start?: string
          monday_enabled?: boolean
          monday_end?: string
          monday_start?: string
          project_id?: string
          saturday_enabled?: boolean
          saturday_end?: string | null
          saturday_start?: string | null
          sunday_enabled?: boolean
          sunday_end?: string | null
          sunday_start?: string | null
          thursday_enabled?: boolean
          thursday_end?: string
          thursday_start?: string
          timezone?: string
          tuesday_enabled?: boolean
          tuesday_end?: string
          tuesday_start?: string
          updated_at?: string
          updated_by?: string | null
          wednesday_enabled?: boolean
          wednesday_end?: string
          wednesday_start?: string
          weekday_enabled?: boolean
          weekday_end?: string
          weekday_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_hours_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: true
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      source_documents: {
        Row: {
          captured_at: string
          content_hash: string
          created_at: string
          extracted_text: string | null
          id: string
          metadata: Json
          project_id: string
          raw_expires_at: string
          run_id: string
          source_id: string
          storage_path: string | null
          title: string | null
          url: string
        }
        Insert: {
          captured_at: string
          content_hash: string
          created_at?: string
          extracted_text?: string | null
          id?: string
          metadata?: Json
          project_id: string
          raw_expires_at?: string
          run_id: string
          source_id: string
          storage_path?: string | null
          title?: string | null
          url: string
        }
        Update: {
          captured_at?: string
          content_hash?: string
          created_at?: string
          extracted_text?: string | null
          id?: string
          metadata?: Json
          project_id?: string
          raw_expires_at?: string
          run_id?: string
          source_id?: string
          storage_path?: string | null
          title?: string | null
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "source_documents_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "source_documents_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "scrape_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "source_documents_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
        ]
      }
      sources: {
        Row: {
          created_at: string
          error_code: string | null
          error_message: string | null
          id: string
          last_scraped_at: string | null
          metadata: Json
          normalized_url: string
          pages_processed: number
          project_id: string
          source_origin: string
          source_type: string
          status: string
          updated_at: string
          url: string
        }
        Insert: {
          created_at?: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          last_scraped_at?: string | null
          metadata?: Json
          normalized_url: string
          pages_processed?: number
          project_id: string
          source_origin?: string
          source_type: string
          status?: string
          updated_at?: string
          url: string
        }
        Update: {
          created_at?: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          last_scraped_at?: string | null
          metadata?: Json
          normalized_url?: string
          pages_processed?: number
          project_id?: string
          source_origin?: string
          source_type?: string
          status?: string
          updated_at?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "sources_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      style_preferences: {
        Row: {
          address_form: string
          created_at: string
          emoji_mode: string
          project_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          address_form?: string
          created_at?: string
          emoji_mode: string
          project_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          address_form?: string
          created_at?: string
          emoji_mode?: string
          project_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "style_preferences_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: true
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      technical_review_queue: {
        Row: {
          created_at: string
          id: string
          matcher_version_id: string
          notes: string | null
          project_id: string
          prompt_version_id: string
          review_status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          matcher_version_id: string
          notes?: string | null
          project_id: string
          prompt_version_id: string
          review_status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          matcher_version_id?: string
          notes?: string | null
          project_id?: string
          prompt_version_id?: string
          review_status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "technical_review_queue_matcher_version_id_fkey"
            columns: ["matcher_version_id"]
            isOneToOne: false
            referencedRelation: "matcher_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "technical_review_queue_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "technical_review_queue_prompt_version_id_fkey"
            columns: ["prompt_version_id"]
            isOneToOne: false
            referencedRelation: "prompt_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      template_overrides: {
        Row: {
          content: string
          created_at: string
          id: string
          is_active: boolean
          project_id: string
          template_key: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          content: string
          created_at?: string
          id?: string
          is_active?: boolean
          project_id: string
          template_key: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          is_active?: boolean
          project_id?: string
          template_key?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "template_overrides_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      validation_runs: {
        Row: {
          completed_at: string | null
          created_at: string
          error_message: string | null
          field_key: string
          id: string
          input_payload: Json
          model: string
          output_payload: Json | null
          project_id: string
          status: string
        }
        Insert: {
          completed_at?: string | null
          created_at?: string
          error_message?: string | null
          field_key: string
          id?: string
          input_payload?: Json
          model: string
          output_payload?: Json | null
          project_id: string
          status: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          error_message?: string | null
          field_key?: string
          id?: string
          input_payload?: Json
          model?: string
          output_payload?: Json | null
          project_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "validation_runs_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      qualifying_weekly_hours_valid: {
        Args: { p_hours: Json }
        Returns: boolean
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  cw: {
    Tables: {
      archive_runs: {
        Row: {
          checksum: string | null
          error_message: string | null
          finished_at: string | null
          id: number
          metadata: Json
          organization_id: string | null
          pages_processed: number
          rows_read: number
          rows_written: number
          source_table: string
          started_at: string
          status: string
          watermark_after: string | null
          watermark_before: string | null
        }
        Insert: {
          checksum?: string | null
          error_message?: string | null
          finished_at?: string | null
          id?: number
          metadata?: Json
          organization_id?: string | null
          pages_processed?: number
          rows_read?: number
          rows_written?: number
          source_table: string
          started_at?: string
          status?: string
          watermark_after?: string | null
          watermark_before?: string | null
        }
        Update: {
          checksum?: string | null
          error_message?: string | null
          finished_at?: string | null
          id?: number
          metadata?: Json
          organization_id?: string | null
          pages_processed?: number
          rows_read?: number
          rows_written?: number
          source_table?: string
          started_at?: string
          status?: string
          watermark_after?: string | null
          watermark_before?: string | null
        }
        Relationships: []
      }
      archive_watermarks: {
        Row: {
          last_archived_at: string
          organization_id: string
          source_table: string
          updated_at: string
        }
        Insert: {
          last_archived_at?: string
          organization_id: string
          source_table: string
          updated_at?: string
        }
        Update: {
          last_archived_at?: string
          organization_id?: string
          source_table?: string
          updated_at?: string
        }
        Relationships: []
      }
      archived_legacy_chatwoot_attribute_history: {
        Row: {
          archive_reason: string | null
          archived_at: string | null
          attribute_key: string | null
          change_source: string | null
          changed_at: string | null
          chatwoot_conversation_id: number | null
          created_at: string | null
          event_key: string | null
          id: number | null
          new_value: Json | null
          old_value: Json | null
        }
        Insert: {
          archive_reason?: string | null
          archived_at?: string | null
          attribute_key?: string | null
          change_source?: string | null
          changed_at?: string | null
          chatwoot_conversation_id?: number | null
          created_at?: string | null
          event_key?: string | null
          id?: number | null
          new_value?: Json | null
          old_value?: Json | null
        }
        Update: {
          archive_reason?: string | null
          archived_at?: string | null
          attribute_key?: string | null
          change_source?: string | null
          changed_at?: string | null
          chatwoot_conversation_id?: number | null
          created_at?: string | null
          event_key?: string | null
          id?: number | null
          new_value?: Json | null
          old_value?: Json | null
        }
        Relationships: []
      }
      archived_legacy_chatwoot_conversations: {
        Row: {
          additional_attributes: Json | null
          agencia: string | null
          agent_last_seen_at_chatwoot: string | null
          agente: boolean | null
          applied_sla: Json | null
          archive_reason: string | null
          archived_at: string | null
          assignee_id: number | null
          assignee_last_seen_at_chatwoot: string | null
          business_stage_current: string | null
          campana: string | null
          can_reply: boolean | null
          canal: string | null
          celular: string | null
          channel_type: string | null
          chatwoot_account_id: number | null
          chatwoot_contact_id: number | null
          chatwoot_conversation_id: number | null
          chatwoot_inbox_id: number | null
          chatwoot_team_id: number | null
          ciudad: string | null
          contact_custom_attributes: Json | null
          contact_last_seen_at_chatwoot: string | null
          conversation_custom_attributes: Json | null
          conversation_url: string | null
          correo: string | null
          created_at: string | null
          created_at_chatwoot: string | null
          custom_attributes: Json | null
          edad: string | null
          external_lead_id: string | null
          fecha_monto_operacion: string | null
          fecha_visita: string | null
          first_message_at: string | null
          first_reply_created_at_chatwoot: string | null
          hora_visita: string | null
          import_batch_id: string | null
          imported_at: string | null
          imported_by: string | null
          inbox_name: string | null
          labels: string[] | null
          last_activity_at_chatwoot: string | null
          last_incoming_message_at: string | null
          last_message_at: string | null
          last_non_activity_message_id: number | null
          last_non_activity_message_preview: string | null
          last_outgoing_message_at: string | null
          meta: Json | null
          monto_operacion: string | null
          muted: boolean | null
          nombre_completo: string | null
          perfil_url: string | null
          priority: string | null
          provider: string | null
          raw_payload: Json | null
          score_interes: number | null
          sla_events: Json | null
          snoozed_until: string | null
          source_system: string | null
          status: string | null
          timestamp_text: string | null
          total_messages: number | null
          unread_count: number | null
          updated_at: string | null
          updated_at_chatwoot: string | null
          uuid: string | null
          waiting_since_chatwoot: string | null
        }
        Insert: {
          additional_attributes?: Json | null
          agencia?: string | null
          agent_last_seen_at_chatwoot?: string | null
          agente?: boolean | null
          applied_sla?: Json | null
          archive_reason?: string | null
          archived_at?: string | null
          assignee_id?: number | null
          assignee_last_seen_at_chatwoot?: string | null
          business_stage_current?: string | null
          campana?: string | null
          can_reply?: boolean | null
          canal?: string | null
          celular?: string | null
          channel_type?: string | null
          chatwoot_account_id?: number | null
          chatwoot_contact_id?: number | null
          chatwoot_conversation_id?: number | null
          chatwoot_inbox_id?: number | null
          chatwoot_team_id?: number | null
          ciudad?: string | null
          contact_custom_attributes?: Json | null
          contact_last_seen_at_chatwoot?: string | null
          conversation_custom_attributes?: Json | null
          conversation_url?: string | null
          correo?: string | null
          created_at?: string | null
          created_at_chatwoot?: string | null
          custom_attributes?: Json | null
          edad?: string | null
          external_lead_id?: string | null
          fecha_monto_operacion?: string | null
          fecha_visita?: string | null
          first_message_at?: string | null
          first_reply_created_at_chatwoot?: string | null
          hora_visita?: string | null
          import_batch_id?: string | null
          imported_at?: string | null
          imported_by?: string | null
          inbox_name?: string | null
          labels?: string[] | null
          last_activity_at_chatwoot?: string | null
          last_incoming_message_at?: string | null
          last_message_at?: string | null
          last_non_activity_message_id?: number | null
          last_non_activity_message_preview?: string | null
          last_outgoing_message_at?: string | null
          meta?: Json | null
          monto_operacion?: string | null
          muted?: boolean | null
          nombre_completo?: string | null
          perfil_url?: string | null
          priority?: string | null
          provider?: string | null
          raw_payload?: Json | null
          score_interes?: number | null
          sla_events?: Json | null
          snoozed_until?: string | null
          source_system?: string | null
          status?: string | null
          timestamp_text?: string | null
          total_messages?: number | null
          unread_count?: number | null
          updated_at?: string | null
          updated_at_chatwoot?: string | null
          uuid?: string | null
          waiting_since_chatwoot?: string | null
        }
        Update: {
          additional_attributes?: Json | null
          agencia?: string | null
          agent_last_seen_at_chatwoot?: string | null
          agente?: boolean | null
          applied_sla?: Json | null
          archive_reason?: string | null
          archived_at?: string | null
          assignee_id?: number | null
          assignee_last_seen_at_chatwoot?: string | null
          business_stage_current?: string | null
          campana?: string | null
          can_reply?: boolean | null
          canal?: string | null
          celular?: string | null
          channel_type?: string | null
          chatwoot_account_id?: number | null
          chatwoot_contact_id?: number | null
          chatwoot_conversation_id?: number | null
          chatwoot_inbox_id?: number | null
          chatwoot_team_id?: number | null
          ciudad?: string | null
          contact_custom_attributes?: Json | null
          contact_last_seen_at_chatwoot?: string | null
          conversation_custom_attributes?: Json | null
          conversation_url?: string | null
          correo?: string | null
          created_at?: string | null
          created_at_chatwoot?: string | null
          custom_attributes?: Json | null
          edad?: string | null
          external_lead_id?: string | null
          fecha_monto_operacion?: string | null
          fecha_visita?: string | null
          first_message_at?: string | null
          first_reply_created_at_chatwoot?: string | null
          hora_visita?: string | null
          import_batch_id?: string | null
          imported_at?: string | null
          imported_by?: string | null
          inbox_name?: string | null
          labels?: string[] | null
          last_activity_at_chatwoot?: string | null
          last_incoming_message_at?: string | null
          last_message_at?: string | null
          last_non_activity_message_id?: number | null
          last_non_activity_message_preview?: string | null
          last_outgoing_message_at?: string | null
          meta?: Json | null
          monto_operacion?: string | null
          muted?: boolean | null
          nombre_completo?: string | null
          perfil_url?: string | null
          priority?: string | null
          provider?: string | null
          raw_payload?: Json | null
          score_interes?: number | null
          sla_events?: Json | null
          snoozed_until?: string | null
          source_system?: string | null
          status?: string | null
          timestamp_text?: string | null
          total_messages?: number | null
          unread_count?: number | null
          updated_at?: string | null
          updated_at_chatwoot?: string | null
          uuid?: string | null
          waiting_since_chatwoot?: string | null
        }
        Relationships: []
      }
      archived_legacy_chatwoot_label_events: {
        Row: {
          added_labels: string[] | null
          archive_reason: string | null
          archived_at: string | null
          chatwoot_conversation_id: number | null
          created_at: string | null
          detected_at: string | null
          event_key: string | null
          event_source: string | null
          id: number | null
          next_labels: string[] | null
          occurred_at: string | null
          previous_labels: string[] | null
          raw_payload: Json | null
          removed_labels: string[] | null
        }
        Insert: {
          added_labels?: string[] | null
          archive_reason?: string | null
          archived_at?: string | null
          chatwoot_conversation_id?: number | null
          created_at?: string | null
          detected_at?: string | null
          event_key?: string | null
          event_source?: string | null
          id?: number | null
          next_labels?: string[] | null
          occurred_at?: string | null
          previous_labels?: string[] | null
          raw_payload?: Json | null
          removed_labels?: string[] | null
        }
        Update: {
          added_labels?: string[] | null
          archive_reason?: string | null
          archived_at?: string | null
          chatwoot_conversation_id?: number | null
          created_at?: string | null
          detected_at?: string | null
          event_key?: string | null
          event_source?: string | null
          id?: number | null
          next_labels?: string[] | null
          occurred_at?: string | null
          previous_labels?: string[] | null
          raw_payload?: Json | null
          removed_labels?: string[] | null
        }
        Relationships: []
      }
      archived_legacy_chatwoot_label_history: {
        Row: {
          action: string | null
          archive_reason: string | null
          archived_at: string | null
          change_source: string | null
          changed_at: string | null
          chatwoot_conversation_id: number | null
          created_at: string | null
          id: number | null
          label: string | null
        }
        Insert: {
          action?: string | null
          archive_reason?: string | null
          archived_at?: string | null
          change_source?: string | null
          changed_at?: string | null
          chatwoot_conversation_id?: number | null
          created_at?: string | null
          id?: number | null
          label?: string | null
        }
        Update: {
          action?: string | null
          archive_reason?: string | null
          archived_at?: string | null
          change_source?: string | null
          changed_at?: string | null
          chatwoot_conversation_id?: number | null
          created_at?: string | null
          id?: number | null
          label?: string | null
        }
        Relationships: []
      }
      archived_legacy_chatwoot_messages: {
        Row: {
          additional_attributes: Json | null
          archive_reason: string | null
          archived_at: string | null
          attachments: Json | null
          chatwoot_account_id: number | null
          chatwoot_contact_id: number | null
          chatwoot_conversation_id: number | null
          chatwoot_inbox_id: number | null
          chatwoot_message_id: number | null
          content: string | null
          content_attributes: Json | null
          content_type: string | null
          created_at: string | null
          created_at_chatwoot: string | null
          external_source_ids: Json | null
          is_private: boolean | null
          message_direction: string | null
          message_type: string | null
          processed_message_content: string | null
          raw_payload: Json | null
          sender: Json | null
          sender_id: number | null
          sender_type: string | null
          sentiment: Json | null
          source_id: string | null
          status: string | null
          updated_at_chatwoot: string | null
        }
        Insert: {
          additional_attributes?: Json | null
          archive_reason?: string | null
          archived_at?: string | null
          attachments?: Json | null
          chatwoot_account_id?: number | null
          chatwoot_contact_id?: number | null
          chatwoot_conversation_id?: number | null
          chatwoot_inbox_id?: number | null
          chatwoot_message_id?: number | null
          content?: string | null
          content_attributes?: Json | null
          content_type?: string | null
          created_at?: string | null
          created_at_chatwoot?: string | null
          external_source_ids?: Json | null
          is_private?: boolean | null
          message_direction?: string | null
          message_type?: string | null
          processed_message_content?: string | null
          raw_payload?: Json | null
          sender?: Json | null
          sender_id?: number | null
          sender_type?: string | null
          sentiment?: Json | null
          source_id?: string | null
          status?: string | null
          updated_at_chatwoot?: string | null
        }
        Update: {
          additional_attributes?: Json | null
          archive_reason?: string | null
          archived_at?: string | null
          attachments?: Json | null
          chatwoot_account_id?: number | null
          chatwoot_contact_id?: number | null
          chatwoot_conversation_id?: number | null
          chatwoot_inbox_id?: number | null
          chatwoot_message_id?: number | null
          content?: string | null
          content_attributes?: Json | null
          content_type?: string | null
          created_at?: string | null
          created_at_chatwoot?: string | null
          external_source_ids?: Json | null
          is_private?: boolean | null
          message_direction?: string | null
          message_type?: string | null
          processed_message_content?: string | null
          raw_payload?: Json | null
          sender?: Json | null
          sender_id?: number | null
          sender_type?: string | null
          sentiment?: Json | null
          source_id?: string | null
          status?: string | null
          updated_at_chatwoot?: string | null
        }
        Relationships: []
      }
      archived_legacy_chatwoot_stage_history: {
        Row: {
          archive_reason: string | null
          archived_at: string | null
          change_reason: string | null
          change_source: string | null
          changed_at: string | null
          chatwoot_conversation_id: number | null
          created_at: string | null
          id: number | null
          new_stage: string | null
          old_stage: string | null
        }
        Insert: {
          archive_reason?: string | null
          archived_at?: string | null
          change_reason?: string | null
          change_source?: string | null
          changed_at?: string | null
          chatwoot_conversation_id?: number | null
          created_at?: string | null
          id?: number | null
          new_stage?: string | null
          old_stage?: string | null
        }
        Update: {
          archive_reason?: string | null
          archived_at?: string | null
          change_reason?: string | null
          change_source?: string | null
          changed_at?: string | null
          chatwoot_conversation_id?: number | null
          created_at?: string | null
          id?: number | null
          new_stage?: string | null
          old_stage?: string | null
        }
        Relationships: []
      }
      attribute_definitions_v2: {
        Row: {
          attribute_description: string | null
          attribute_display_name: string | null
          attribute_display_type: string | null
          attribute_key: string
          attribute_model: string | null
          attribute_scope: string
          attribute_values: Json | null
          chatwoot_account_id: number | null
          chatwoot_attribute_id: number
          created_at: string
          created_at_chatwoot: string | null
          default_value: Json | null
          id: number
          organization_id: string
          raw_payload: Json
          regex_cue: string | null
          regex_pattern: string | null
          updated_at: string
          updated_at_chatwoot: string | null
        }
        Insert: {
          attribute_description?: string | null
          attribute_display_name?: string | null
          attribute_display_type?: string | null
          attribute_key: string
          attribute_model?: string | null
          attribute_scope: string
          attribute_values?: Json | null
          chatwoot_account_id?: number | null
          chatwoot_attribute_id: number
          created_at?: string
          created_at_chatwoot?: string | null
          default_value?: Json | null
          id?: number
          organization_id: string
          raw_payload?: Json
          regex_cue?: string | null
          regex_pattern?: string | null
          updated_at?: string
          updated_at_chatwoot?: string | null
        }
        Update: {
          attribute_description?: string | null
          attribute_display_name?: string | null
          attribute_display_type?: string | null
          attribute_key?: string
          attribute_model?: string | null
          attribute_scope?: string
          attribute_values?: Json | null
          chatwoot_account_id?: number | null
          chatwoot_attribute_id?: number
          created_at?: string
          created_at_chatwoot?: string | null
          default_value?: Json | null
          id?: number
          organization_id?: string
          raw_payload?: Json
          regex_cue?: string | null
          regex_pattern?: string | null
          updated_at?: string
          updated_at_chatwoot?: string | null
        }
        Relationships: []
      }
      automated_report_runs: {
        Row: {
          automated_report_id: string | null
          chatwoot_account_id: number | null
          critical_profile_key: string | null
          error_message: string | null
          file_formats: string[]
          finished_at: string | null
          id: string
          metadata: Json
          organization_id: string | null
          recipients: string | null
          report_scope: string | null
          scheduled_for: string | null
          started_at: string
          status: string
          tab_ids: string[]
        }
        Insert: {
          automated_report_id?: string | null
          chatwoot_account_id?: number | null
          critical_profile_key?: string | null
          error_message?: string | null
          file_formats?: string[]
          finished_at?: string | null
          id?: string
          metadata?: Json
          organization_id?: string | null
          recipients?: string | null
          report_scope?: string | null
          scheduled_for?: string | null
          started_at?: string
          status?: string
          tab_ids?: string[]
        }
        Update: {
          automated_report_id?: string | null
          chatwoot_account_id?: number | null
          critical_profile_key?: string | null
          error_message?: string | null
          file_formats?: string[]
          finished_at?: string | null
          id?: string
          metadata?: Json
          organization_id?: string | null
          recipients?: string | null
          report_scope?: string | null
          scheduled_for?: string | null
          started_at?: string
          status?: string
          tab_ids?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "automated_report_runs_automated_report_id_fkey"
            columns: ["automated_report_id"]
            isOneToOne: false
            referencedRelation: "automated_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      automated_reports: {
        Row: {
          chatwoot_account_id: number | null
          created_at: string | null
          created_by: string | null
          created_by_email: string | null
          critical_profile_key: string | null
          date_range_mode: string
          file_formats: string[]
          filters: Json
          frequency: string
          id: string
          is_active: boolean | null
          last_error: string | null
          last_run_at: string | null
          last_status: string | null
          name: string
          organization_id: string | null
          recipients: string
          report_scope: string
          schedule_days: string[]
          schedule_month_day: number | null
          schedule_time: string
          tab_ids: string[]
          updated_at: string | null
        }
        Insert: {
          chatwoot_account_id?: number | null
          created_at?: string | null
          created_by?: string | null
          created_by_email?: string | null
          critical_profile_key?: string | null
          date_range_mode?: string
          file_formats?: string[]
          filters?: Json
          frequency?: string
          id?: string
          is_active?: boolean | null
          last_error?: string | null
          last_run_at?: string | null
          last_status?: string | null
          name: string
          organization_id?: string | null
          recipients: string
          report_scope?: string
          schedule_days?: string[]
          schedule_month_day?: number | null
          schedule_time?: string
          tab_ids?: string[]
          updated_at?: string | null
        }
        Update: {
          chatwoot_account_id?: number | null
          created_at?: string | null
          created_by?: string | null
          created_by_email?: string | null
          critical_profile_key?: string | null
          date_range_mode?: string
          file_formats?: string[]
          filters?: Json
          frequency?: string
          id?: string
          is_active?: boolean | null
          last_error?: string | null
          last_run_at?: string | null
          last_status?: string | null
          name?: string
          organization_id?: string | null
          recipients?: string
          report_scope?: string
          schedule_days?: string[]
          schedule_month_day?: number | null
          schedule_time?: string
          tab_ids?: string[]
          updated_at?: string | null
        }
        Relationships: []
      }
      chatwoot_data_plane_config: {
        Row: {
          cutover_started_at: string | null
          dual_write_enabled: boolean
          read_model: string
          rollback_until: string | null
          singleton: boolean
          updated_at: string
        }
        Insert: {
          cutover_started_at?: string | null
          dual_write_enabled?: boolean
          read_model?: string
          rollback_until?: string | null
          singleton?: boolean
          updated_at?: string
        }
        Update: {
          cutover_started_at?: string | null
          dual_write_enabled?: boolean
          read_model?: string
          rollback_until?: string | null
          singleton?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      contact_inboxes_v2: {
        Row: {
          channel_type: string | null
          chatwoot_account_id: number | null
          chatwoot_contact_id: number
          chatwoot_inbox_id: number | null
          created_at: string
          id: number
          inbox_name: string | null
          organization_id: string
          provider: string | null
          raw_payload: Json
          source_id: string | null
          updated_at: string
        }
        Insert: {
          channel_type?: string | null
          chatwoot_account_id?: number | null
          chatwoot_contact_id: number
          chatwoot_inbox_id?: number | null
          created_at?: string
          id?: number
          inbox_name?: string | null
          organization_id: string
          provider?: string | null
          raw_payload?: Json
          source_id?: string | null
          updated_at?: string
        }
        Update: {
          channel_type?: string | null
          chatwoot_account_id?: number | null
          chatwoot_contact_id?: number
          chatwoot_inbox_id?: number | null
          created_at?: string
          id?: number
          inbox_name?: string | null
          organization_id?: string
          provider?: string | null
          raw_payload?: Json
          source_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_inboxes_v2_contact_fk"
            columns: ["organization_id", "chatwoot_contact_id"]
            isOneToOne: false
            referencedRelation: "contacts_current_v2"
            referencedColumns: ["organization_id", "chatwoot_contact_id"]
          },
        ]
      }
      contact_purge_tombstones: {
        Row: {
          chatwoot_account_id: number
          chatwoot_contact_id: number
          chatwoot_conversation_ids: number[]
          organization_id: string
          purged_at: string
          requested_by: string | null
        }
        Insert: {
          chatwoot_account_id: number
          chatwoot_contact_id: number
          chatwoot_conversation_ids?: number[]
          organization_id: string
          purged_at?: string
          requested_by?: string | null
        }
        Update: {
          chatwoot_account_id?: number
          chatwoot_contact_id?: number
          chatwoot_conversation_ids?: number[]
          organization_id?: string
          purged_at?: string
          requested_by?: string | null
        }
        Relationships: []
      }
      contacts_current_v2: {
        Row: {
          additional_attributes: Json
          availability_status: string | null
          blocked: boolean | null
          chatwoot_account_id: number | null
          chatwoot_contact_id: number
          created_at: string
          created_at_chatwoot: string | null
          custom_attributes: Json
          email: string | null
          first_seen_at: string
          identifier: string | null
          last_activity_at_chatwoot: string | null
          last_seen_at: string
          lead_identity_key: string | null
          name: string | null
          organization_id: string
          phone_number: string | null
          raw_payload: Json
          thumbnail: string | null
          updated_at: string
        }
        Insert: {
          additional_attributes?: Json
          availability_status?: string | null
          blocked?: boolean | null
          chatwoot_account_id?: number | null
          chatwoot_contact_id: number
          created_at?: string
          created_at_chatwoot?: string | null
          custom_attributes?: Json
          email?: string | null
          first_seen_at?: string
          identifier?: string | null
          last_activity_at_chatwoot?: string | null
          last_seen_at?: string
          lead_identity_key?: string | null
          name?: string | null
          organization_id: string
          phone_number?: string | null
          raw_payload?: Json
          thumbnail?: string | null
          updated_at?: string
        }
        Update: {
          additional_attributes?: Json
          availability_status?: string | null
          blocked?: boolean | null
          chatwoot_account_id?: number | null
          chatwoot_contact_id?: number
          created_at?: string
          created_at_chatwoot?: string | null
          custom_attributes?: Json
          email?: string | null
          first_seen_at?: string
          identifier?: string | null
          last_activity_at_chatwoot?: string | null
          last_seen_at?: string
          lead_identity_key?: string | null
          name?: string | null
          organization_id?: string
          phone_number?: string | null
          raw_payload?: Json
          thumbnail?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      conversation_attribute_history_v2: {
        Row: {
          attribute_key: string
          change_source: string
          changed_at: string
          chatwoot_conversation_id: number
          created_at: string
          event_key: string | null
          id: number
          new_value: Json | null
          old_value: Json | null
          organization_id: string
        }
        Insert: {
          attribute_key: string
          change_source?: string
          changed_at?: string
          chatwoot_conversation_id: number
          created_at?: string
          event_key?: string | null
          id?: number
          new_value?: Json | null
          old_value?: Json | null
          organization_id: string
        }
        Update: {
          attribute_key?: string
          change_source?: string
          changed_at?: string
          chatwoot_conversation_id?: number
          created_at?: string
          event_key?: string | null
          id?: number
          new_value?: Json | null
          old_value?: Json | null
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_attribute_history_v2_conversation_fk"
            columns: ["organization_id", "chatwoot_conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations_current_v2"
            referencedColumns: ["organization_id", "chatwoot_conversation_id"]
          },
        ]
      }
      conversation_inventory_state: {
        Row: {
          chatwoot_account_id: number
          chatwoot_conversation_id: number
          consecutive_missing_scans: number
          last_missing_at: string | null
          last_run_id: number | null
          last_seen_at: string | null
          organization_id: string
          updated_at: string
        }
        Insert: {
          chatwoot_account_id: number
          chatwoot_conversation_id: number
          consecutive_missing_scans?: number
          last_missing_at?: string | null
          last_run_id?: number | null
          last_seen_at?: string | null
          organization_id: string
          updated_at?: string
        }
        Update: {
          chatwoot_account_id?: number
          chatwoot_conversation_id?: number
          consecutive_missing_scans?: number
          last_missing_at?: string | null
          last_run_id?: number | null
          last_seen_at?: string | null
          organization_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      conversation_label_events_v2: {
        Row: {
          added_labels: string[]
          assigned_user_id_at_event: string | null
          chatwoot_conversation_id: number
          created_at: string
          detected_at: string
          event_key: string | null
          event_source: string
          id: number
          next_labels: string[]
          occurred_at: string
          organization_id: string
          previous_labels: string[]
          raw_payload: Json
          removed_labels: string[]
        }
        Insert: {
          added_labels?: string[]
          assigned_user_id_at_event?: string | null
          chatwoot_conversation_id: number
          created_at?: string
          detected_at?: string
          event_key?: string | null
          event_source?: string
          id?: number
          next_labels?: string[]
          occurred_at?: string
          organization_id: string
          previous_labels?: string[]
          raw_payload?: Json
          removed_labels?: string[]
        }
        Update: {
          added_labels?: string[]
          assigned_user_id_at_event?: string | null
          chatwoot_conversation_id?: number
          created_at?: string
          detected_at?: string
          event_key?: string | null
          event_source?: string
          id?: number
          next_labels?: string[]
          occurred_at?: string
          organization_id?: string
          previous_labels?: string[]
          raw_payload?: Json
          removed_labels?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "conversation_label_events_v2_conversation_fk"
            columns: ["organization_id", "chatwoot_conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations_current_v2"
            referencedColumns: ["organization_id", "chatwoot_conversation_id"]
          },
        ]
      }
      conversation_source_tombstones: {
        Row: {
          chatwoot_account_id: number
          chatwoot_conversation_id: number
          deletion_reason: string
          detected_at: string
          detection_run_id: number | null
          organization_id: string
          source_deleted_at: string
        }
        Insert: {
          chatwoot_account_id: number
          chatwoot_conversation_id: number
          deletion_reason?: string
          detected_at?: string
          detection_run_id?: number | null
          organization_id: string
          source_deleted_at: string
        }
        Update: {
          chatwoot_account_id?: number
          chatwoot_conversation_id?: number
          deletion_reason?: string
          detected_at?: string
          detection_run_id?: number | null
          organization_id?: string
          source_deleted_at?: string
        }
        Relationships: []
      }
      conversations_current_v2: {
        Row: {
          additional_attributes: Json
          agencia: string | null
          agent_last_seen_at_chatwoot: string | null
          agente: boolean | null
          applied_sla: Json
          assignee_id: number | null
          assignee_last_seen_at_chatwoot: string | null
          business_stage_current: string | null
          campana: string | null
          can_reply: boolean | null
          canal: string | null
          celular: string | null
          channel_type: string | null
          chatwoot_account_id: number | null
          chatwoot_contact_id: number | null
          chatwoot_conversation_id: number
          chatwoot_inbox_id: number | null
          chatwoot_team_id: number | null
          ciudad: string | null
          contact_custom_attributes: Json
          contact_last_seen_at_chatwoot: string | null
          contact_source_id: string | null
          conversation_custom_attributes: Json
          conversation_url: string | null
          correo: string | null
          created_at: string
          created_at_chatwoot: string | null
          custom_attributes: Json
          edad: string | null
          external_lead_id: string | null
          fecha_monto_operacion: string | null
          fecha_visita: string | null
          first_message_at: string | null
          first_reply_created_at_chatwoot: string | null
          hora_visita: string | null
          import_batch_id: string | null
          imported_at: string | null
          imported_by: string | null
          inbox_name: string | null
          labels: string[]
          last_activity_at_chatwoot: string | null
          last_incoming_message_at: string | null
          last_message_at: string | null
          last_non_activity_message_id: number | null
          last_non_activity_message_preview: string | null
          last_outgoing_message_at: string | null
          meta: Json
          meta_capi_appt_event_id: string | null
          meta_capi_appt_sent_at: string | null
          meta_capi_appt_status: string | null
          meta_capi_attempts: number
          meta_capi_last_error: string | null
          meta_capi_lead_event_id: string | null
          meta_capi_lead_sent_at: string | null
          meta_capi_lead_status: string | null
          meta_capi_sale_event_id: string | null
          meta_capi_sale_sent_at: string | null
          meta_capi_sale_status: string | null
          monto_operacion: string | null
          muted: boolean | null
          nombre_completo: string | null
          organization_id: string
          perfil_url: string | null
          priority: string | null
          provider: string | null
          raw_payload: Json
          sale_origin: string | null
          score_interes: number | null
          sla_events: Json
          snoozed_until: string | null
          source_system: string | null
          status: string | null
          timestamp_text: string | null
          total_messages: number
          unread_count: number | null
          updated_at: string
          updated_at_chatwoot: string | null
          uuid: string | null
          waiting_since_chatwoot: string | null
        }
        Insert: {
          additional_attributes?: Json
          agencia?: string | null
          agent_last_seen_at_chatwoot?: string | null
          agente?: boolean | null
          applied_sla?: Json
          assignee_id?: number | null
          assignee_last_seen_at_chatwoot?: string | null
          business_stage_current?: string | null
          campana?: string | null
          can_reply?: boolean | null
          canal?: string | null
          celular?: string | null
          channel_type?: string | null
          chatwoot_account_id?: number | null
          chatwoot_contact_id?: number | null
          chatwoot_conversation_id: number
          chatwoot_inbox_id?: number | null
          chatwoot_team_id?: number | null
          ciudad?: string | null
          contact_custom_attributes?: Json
          contact_last_seen_at_chatwoot?: string | null
          contact_source_id?: string | null
          conversation_custom_attributes?: Json
          conversation_url?: string | null
          correo?: string | null
          created_at?: string
          created_at_chatwoot?: string | null
          custom_attributes?: Json
          edad?: string | null
          external_lead_id?: string | null
          fecha_monto_operacion?: string | null
          fecha_visita?: string | null
          first_message_at?: string | null
          first_reply_created_at_chatwoot?: string | null
          hora_visita?: string | null
          import_batch_id?: string | null
          imported_at?: string | null
          imported_by?: string | null
          inbox_name?: string | null
          labels?: string[]
          last_activity_at_chatwoot?: string | null
          last_incoming_message_at?: string | null
          last_message_at?: string | null
          last_non_activity_message_id?: number | null
          last_non_activity_message_preview?: string | null
          last_outgoing_message_at?: string | null
          meta?: Json
          meta_capi_appt_event_id?: string | null
          meta_capi_appt_sent_at?: string | null
          meta_capi_appt_status?: string | null
          meta_capi_attempts?: number
          meta_capi_last_error?: string | null
          meta_capi_lead_event_id?: string | null
          meta_capi_lead_sent_at?: string | null
          meta_capi_lead_status?: string | null
          meta_capi_sale_event_id?: string | null
          meta_capi_sale_sent_at?: string | null
          meta_capi_sale_status?: string | null
          monto_operacion?: string | null
          muted?: boolean | null
          nombre_completo?: string | null
          organization_id: string
          perfil_url?: string | null
          priority?: string | null
          provider?: string | null
          raw_payload?: Json
          sale_origin?: string | null
          score_interes?: number | null
          sla_events?: Json
          snoozed_until?: string | null
          source_system?: string | null
          status?: string | null
          timestamp_text?: string | null
          total_messages?: number
          unread_count?: number | null
          updated_at?: string
          updated_at_chatwoot?: string | null
          uuid?: string | null
          waiting_since_chatwoot?: string | null
        }
        Update: {
          additional_attributes?: Json
          agencia?: string | null
          agent_last_seen_at_chatwoot?: string | null
          agente?: boolean | null
          applied_sla?: Json
          assignee_id?: number | null
          assignee_last_seen_at_chatwoot?: string | null
          business_stage_current?: string | null
          campana?: string | null
          can_reply?: boolean | null
          canal?: string | null
          celular?: string | null
          channel_type?: string | null
          chatwoot_account_id?: number | null
          chatwoot_contact_id?: number | null
          chatwoot_conversation_id?: number
          chatwoot_inbox_id?: number | null
          chatwoot_team_id?: number | null
          ciudad?: string | null
          contact_custom_attributes?: Json
          contact_last_seen_at_chatwoot?: string | null
          contact_source_id?: string | null
          conversation_custom_attributes?: Json
          conversation_url?: string | null
          correo?: string | null
          created_at?: string
          created_at_chatwoot?: string | null
          custom_attributes?: Json
          edad?: string | null
          external_lead_id?: string | null
          fecha_monto_operacion?: string | null
          fecha_visita?: string | null
          first_message_at?: string | null
          first_reply_created_at_chatwoot?: string | null
          hora_visita?: string | null
          import_batch_id?: string | null
          imported_at?: string | null
          imported_by?: string | null
          inbox_name?: string | null
          labels?: string[]
          last_activity_at_chatwoot?: string | null
          last_incoming_message_at?: string | null
          last_message_at?: string | null
          last_non_activity_message_id?: number | null
          last_non_activity_message_preview?: string | null
          last_outgoing_message_at?: string | null
          meta?: Json
          meta_capi_appt_event_id?: string | null
          meta_capi_appt_sent_at?: string | null
          meta_capi_appt_status?: string | null
          meta_capi_attempts?: number
          meta_capi_last_error?: string | null
          meta_capi_lead_event_id?: string | null
          meta_capi_lead_sent_at?: string | null
          meta_capi_lead_status?: string | null
          meta_capi_sale_event_id?: string | null
          meta_capi_sale_sent_at?: string | null
          meta_capi_sale_status?: string | null
          monto_operacion?: string | null
          muted?: boolean | null
          nombre_completo?: string | null
          organization_id?: string
          perfil_url?: string | null
          priority?: string | null
          provider?: string | null
          raw_payload?: Json
          sale_origin?: string | null
          score_interes?: number | null
          sla_events?: Json
          snoozed_until?: string | null
          source_system?: string | null
          status?: string | null
          timestamp_text?: string | null
          total_messages?: number
          unread_count?: number | null
          updated_at?: string
          updated_at_chatwoot?: string | null
          uuid?: string | null
          waiting_since_chatwoot?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "conversations_current_v2_contact_fk"
            columns: ["organization_id", "chatwoot_contact_id"]
            isOneToOne: false
            referencedRelation: "contacts_current_v2"
            referencedColumns: ["organization_id", "chatwoot_contact_id"]
          },
        ]
      }
      dashboard_tag_settings: {
        Row: {
          account_id: number | null
          id: string
          organization_id: string | null
          settings: Json
          updated_at: string | null
        }
        Insert: {
          account_id?: number | null
          id?: string
          organization_id?: string | null
          settings?: Json
          updated_at?: string | null
        }
        Update: {
          account_id?: number | null
          id?: string
          organization_id?: string | null
          settings?: Json
          updated_at?: string | null
        }
        Relationships: []
      }
      import_batch_errors: {
        Row: {
          chatwoot_account_id: number | null
          created_at: string
          field_name: string | null
          id: number
          import_batch_id: string | null
          organization_id: string
          raw_row: Json
          reason: string
          row_number: number
          severity: string
        }
        Insert: {
          chatwoot_account_id?: number | null
          created_at?: string
          field_name?: string | null
          id?: number
          import_batch_id?: string | null
          organization_id: string
          raw_row?: Json
          reason: string
          row_number: number
          severity?: string
        }
        Update: {
          chatwoot_account_id?: number | null
          created_at?: string
          field_name?: string | null
          id?: number
          import_batch_id?: string | null
          organization_id?: string
          raw_row?: Json
          reason?: string
          row_number?: number
          severity?: string
        }
        Relationships: [
          {
            foreignKeyName: "import_batch_errors_import_batch_id_fkey"
            columns: ["import_batch_id"]
            isOneToOne: false
            referencedRelation: "import_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      import_batches: {
        Row: {
          chatwoot_account_id: number | null
          create_count: number
          created_at: string
          error_message: string | null
          file_name: string
          file_type: string
          finished_at: string | null
          id: string
          imported_by: string | null
          imported_by_email: string | null
          mapping: Json
          organization_id: string
          row_count: number
          skipped_count: number
          source_system: string
          started_at: string
          stats: Json
          status: string
          update_count: number
          valid_count: number
        }
        Insert: {
          chatwoot_account_id?: number | null
          create_count?: number
          created_at?: string
          error_message?: string | null
          file_name: string
          file_type: string
          finished_at?: string | null
          id?: string
          imported_by?: string | null
          imported_by_email?: string | null
          mapping?: Json
          organization_id: string
          row_count?: number
          skipped_count?: number
          source_system?: string
          started_at?: string
          stats?: Json
          status?: string
          update_count?: number
          valid_count?: number
        }
        Update: {
          chatwoot_account_id?: number | null
          create_count?: number
          created_at?: string
          error_message?: string | null
          file_name?: string
          file_type?: string
          finished_at?: string | null
          id?: string
          imported_by?: string | null
          imported_by_email?: string | null
          mapping?: Json
          organization_id?: string
          row_count?: number
          skipped_count?: number
          source_system?: string
          started_at?: string
          stats?: Json
          status?: string
          update_count?: number
          valid_count?: number
        }
        Relationships: []
      }
      inboxes_v2: {
        Row: {
          avatar_url: string | null
          channel_type: string | null
          chatwoot_account_id: number | null
          chatwoot_inbox_id: number
          created_at: string
          enable_auto_assignment: boolean | null
          greeting_enabled: boolean | null
          name: string | null
          organization_id: string
          raw_payload: Json
          updated_at: string
          web_widget_script: string | null
          website_token: string | null
          website_url: string | null
          welcome_tagline: string | null
          welcome_title: string | null
          widget_color: string | null
        }
        Insert: {
          avatar_url?: string | null
          channel_type?: string | null
          chatwoot_account_id?: number | null
          chatwoot_inbox_id: number
          created_at?: string
          enable_auto_assignment?: boolean | null
          greeting_enabled?: boolean | null
          name?: string | null
          organization_id: string
          raw_payload?: Json
          updated_at?: string
          web_widget_script?: string | null
          website_token?: string | null
          website_url?: string | null
          welcome_tagline?: string | null
          welcome_title?: string | null
          widget_color?: string | null
        }
        Update: {
          avatar_url?: string | null
          channel_type?: string | null
          chatwoot_account_id?: number | null
          chatwoot_inbox_id?: number
          created_at?: string
          enable_auto_assignment?: boolean | null
          greeting_enabled?: boolean | null
          name?: string | null
          organization_id?: string
          raw_payload?: Json
          updated_at?: string
          web_widget_script?: string | null
          website_token?: string | null
          website_url?: string | null
          welcome_tagline?: string | null
          welcome_title?: string | null
          widget_color?: string | null
        }
        Relationships: []
      }
      label_catalog_v2: {
        Row: {
          account_id: number
          chatwoot_account_id: number | null
          chatwoot_label_id: number | null
          color: string | null
          created_at: string
          description: string | null
          first_seen_at: string
          id: number
          last_seen_at: string
          normalized_title: string | null
          organization_id: string
          raw_payload: Json
          show_on_sidebar: boolean | null
          title: string
          updated_at: string
        }
        Insert: {
          account_id?: number
          chatwoot_account_id?: number | null
          chatwoot_label_id?: number | null
          color?: string | null
          created_at?: string
          description?: string | null
          first_seen_at?: string
          id?: number
          last_seen_at?: string
          normalized_title?: never
          organization_id: string
          raw_payload?: Json
          show_on_sidebar?: boolean | null
          title: string
          updated_at?: string
        }
        Update: {
          account_id?: number
          chatwoot_account_id?: number | null
          chatwoot_label_id?: number | null
          color?: string | null
          created_at?: string
          description?: string | null
          first_seen_at?: string
          id?: number
          last_seen_at?: string
          normalized_title?: never
          organization_id?: string
          raw_payload?: Json
          show_on_sidebar?: boolean | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      messages_v2: {
        Row: {
          additional_attributes: Json
          attachments: Json
          chatwoot_account_id: number | null
          chatwoot_contact_id: number | null
          chatwoot_conversation_id: number
          chatwoot_inbox_id: number | null
          chatwoot_message_id: number
          content: string | null
          content_attributes: Json
          content_type: string | null
          created_at: string
          created_at_chatwoot: string | null
          external_source_ids: Json
          is_private: boolean
          message_direction: string
          message_type: string | null
          organization_id: string
          processed_message_content: string | null
          raw_payload: Json
          sender: Json
          sender_id: number | null
          sender_type: string | null
          sentiment: Json
          source_id: string | null
          status: string | null
          updated_at_chatwoot: string | null
        }
        Insert: {
          additional_attributes?: Json
          attachments?: Json
          chatwoot_account_id?: number | null
          chatwoot_contact_id?: number | null
          chatwoot_conversation_id: number
          chatwoot_inbox_id?: number | null
          chatwoot_message_id: number
          content?: string | null
          content_attributes?: Json
          content_type?: string | null
          created_at?: string
          created_at_chatwoot?: string | null
          external_source_ids?: Json
          is_private?: boolean
          message_direction?: string
          message_type?: string | null
          organization_id: string
          processed_message_content?: string | null
          raw_payload?: Json
          sender?: Json
          sender_id?: number | null
          sender_type?: string | null
          sentiment?: Json
          source_id?: string | null
          status?: string | null
          updated_at_chatwoot?: string | null
        }
        Update: {
          additional_attributes?: Json
          attachments?: Json
          chatwoot_account_id?: number | null
          chatwoot_contact_id?: number | null
          chatwoot_conversation_id?: number
          chatwoot_inbox_id?: number | null
          chatwoot_message_id?: number
          content?: string | null
          content_attributes?: Json
          content_type?: string | null
          created_at?: string
          created_at_chatwoot?: string | null
          external_source_ids?: Json
          is_private?: boolean
          message_direction?: string
          message_type?: string | null
          organization_id?: string
          processed_message_content?: string | null
          raw_payload?: Json
          sender?: Json
          sender_id?: number | null
          sender_type?: string | null
          sentiment?: Json
          source_id?: string | null
          status?: string | null
          updated_at_chatwoot?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "messages_v2_conversation_fk"
            columns: ["organization_id", "chatwoot_conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations_current_v2"
            referencedColumns: ["organization_id", "chatwoot_conversation_id"]
          },
        ]
      }
      meta_ads_configs: {
        Row: {
          access_token: string | null
          account_id: number
          ad_account_id: string
          configured_at: string
          configured_by: string | null
          created_at: string
          enabled: boolean
          graph_api_version: string
          id: string
          organization_id: string
          token_last_four: string
          updated_at: string
        }
        Insert: {
          access_token?: string | null
          account_id?: number
          ad_account_id: string
          configured_at?: string
          configured_by?: string | null
          created_at?: string
          enabled?: boolean
          graph_api_version?: string
          id?: string
          organization_id: string
          token_last_four?: string
          updated_at?: string
        }
        Update: {
          access_token?: string | null
          account_id?: number
          ad_account_id?: string
          configured_at?: string
          configured_by?: string | null
          created_at?: string
          enabled?: boolean
          graph_api_version?: string
          id?: string
          organization_id?: string
          token_last_four?: string
          updated_at?: string
        }
        Relationships: []
      }
      meta_ads_sync_runs: {
        Row: {
          ad_account_id: string
          cache_hit: boolean
          campaign_rows: number
          date_start: string
          date_stop: string
          error_message: string | null
          finished_at: string | null
          force_refresh: boolean
          id: string
          insight_rows: number
          metadata: Json
          rate_limit_usage: Json
          returned_rows: number
          started_at: string
          status: string
        }
        Insert: {
          ad_account_id: string
          cache_hit?: boolean
          campaign_rows?: number
          date_start: string
          date_stop: string
          error_message?: string | null
          finished_at?: string | null
          force_refresh?: boolean
          id?: string
          insight_rows?: number
          metadata?: Json
          rate_limit_usage?: Json
          returned_rows?: number
          started_at?: string
          status?: string
        }
        Update: {
          ad_account_id?: string
          cache_hit?: boolean
          campaign_rows?: number
          date_start?: string
          date_stop?: string
          error_message?: string | null
          finished_at?: string | null
          force_refresh?: boolean
          id?: string
          insight_rows?: number
          metadata?: Json
          rate_limit_usage?: Json
          returned_rows?: number
          started_at?: string
          status?: string
        }
        Relationships: []
      }
      meta_adset_insights_cache: {
        Row: {
          action_values: Json
          actions: Json
          ad_account_id: string
          adset_id: string | null
          adset_name: string | null
          cache_key: string
          campaign_id: string
          campaign_name: string | null
          clicks: number
          cost_per_action_type: Json
          cpc: number
          cpm: number
          ctr: number
          date_start: string
          date_stop: string
          fetched_at: string
          frequency: number
          id: string
          impressions: number
          inline_link_clicks: number
          objective: string | null
          outbound_clicks: number
          purchase_roas: Json
          raw_payload: Json
          reach: number
          request_date_start: string
          request_date_stop: string
          spend: number
          unique_clicks: number
          updated_at: string
        }
        Insert: {
          action_values?: Json
          actions?: Json
          ad_account_id: string
          adset_id?: string | null
          adset_name?: string | null
          cache_key: string
          campaign_id: string
          campaign_name?: string | null
          clicks?: number
          cost_per_action_type?: Json
          cpc?: number
          cpm?: number
          ctr?: number
          date_start: string
          date_stop: string
          fetched_at?: string
          frequency?: number
          id?: string
          impressions?: number
          inline_link_clicks?: number
          objective?: string | null
          outbound_clicks?: number
          purchase_roas?: Json
          raw_payload?: Json
          reach?: number
          request_date_start: string
          request_date_stop: string
          spend?: number
          unique_clicks?: number
          updated_at?: string
        }
        Update: {
          action_values?: Json
          actions?: Json
          ad_account_id?: string
          adset_id?: string | null
          adset_name?: string | null
          cache_key?: string
          campaign_id?: string
          campaign_name?: string | null
          clicks?: number
          cost_per_action_type?: Json
          cpc?: number
          cpm?: number
          ctr?: number
          date_start?: string
          date_stop?: string
          fetched_at?: string
          frequency?: number
          id?: string
          impressions?: number
          inline_link_clicks?: number
          objective?: string | null
          outbound_clicks?: number
          purchase_roas?: Json
          raw_payload?: Json
          reach?: number
          request_date_start?: string
          request_date_stop?: string
          spend?: number
          unique_clicks?: number
          updated_at?: string
        }
        Relationships: []
      }
      meta_campaigns_current: {
        Row: {
          ad_account_id: string
          campaign_id: string
          created_time: string | null
          effective_status: string | null
          fetched_at: string
          id: string
          name: string | null
          objective: string | null
          raw_payload: Json
          start_time: string | null
          status: string | null
          stop_time: string | null
          updated_at: string
        }
        Insert: {
          ad_account_id: string
          campaign_id: string
          created_time?: string | null
          effective_status?: string | null
          fetched_at?: string
          id?: string
          name?: string | null
          objective?: string | null
          raw_payload?: Json
          start_time?: string | null
          status?: string | null
          stop_time?: string | null
          updated_at?: string
        }
        Update: {
          ad_account_id?: string
          campaign_id?: string
          created_time?: string | null
          effective_status?: string | null
          fetched_at?: string
          id?: string
          name?: string | null
          objective?: string | null
          raw_payload?: Json
          start_time?: string | null
          status?: string | null
          stop_time?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      meta_capi_configs: {
        Row: {
          access_token: string | null
          account_id: number
          action_source: string
          appointment_status: string
          client_user_agent: string
          configured_at: string
          configured_by: string | null
          created_at: string
          dataset_assignment: Json
          dataset_id: string
          default_channel: string
          enabled: boolean
          event_name: string
          event_source_url: string
          graph_version: string
          id: string
          instagram_account_id: string | null
          instagram_dataset_id: string | null
          messaging_dataset_id: string | null
          messenger_dataset_id: string | null
          organization_id: string
          page_id: string | null
          source: string
          sweeper_enabled: boolean
          sweeper_lead_enabled: boolean
          system_name: string
          test_event_code: string
          token_last_four: string
          updated_at: string
          whatsapp_business_account_id: string | null
        }
        Insert: {
          access_token?: string | null
          account_id?: number
          action_source?: string
          appointment_status?: string
          client_user_agent?: string
          configured_at?: string
          configured_by?: string | null
          created_at?: string
          dataset_assignment?: Json
          dataset_id: string
          default_channel?: string
          enabled?: boolean
          event_name?: string
          event_source_url: string
          graph_version?: string
          id?: string
          instagram_account_id?: string | null
          instagram_dataset_id?: string | null
          messaging_dataset_id?: string | null
          messenger_dataset_id?: string | null
          organization_id: string
          page_id?: string | null
          source?: string
          sweeper_enabled?: boolean
          sweeper_lead_enabled?: boolean
          system_name?: string
          test_event_code?: string
          token_last_four?: string
          updated_at?: string
          whatsapp_business_account_id?: string | null
        }
        Update: {
          access_token?: string | null
          account_id?: number
          action_source?: string
          appointment_status?: string
          client_user_agent?: string
          configured_at?: string
          configured_by?: string | null
          created_at?: string
          dataset_assignment?: Json
          dataset_id?: string
          default_channel?: string
          enabled?: boolean
          event_name?: string
          event_source_url?: string
          graph_version?: string
          id?: string
          instagram_account_id?: string | null
          instagram_dataset_id?: string | null
          messaging_dataset_id?: string | null
          messenger_dataset_id?: string | null
          organization_id?: string
          page_id?: string | null
          source?: string
          sweeper_enabled?: boolean
          sweeper_lead_enabled?: boolean
          system_name?: string
          test_event_code?: string
          token_last_four?: string
          updated_at?: string
          whatsapp_business_account_id?: string | null
        }
        Relationships: []
      }
      meta_capi_events: {
        Row: {
          account_id: number
          conversation_id: string | null
          created_at: string
          error_message: string | null
          event_id: string | null
          event_kind: string
          event_name: string | null
          id: string
          meeting_id: string | null
          organization_id: string | null
          request_payload: Json
          response_payload: Json
          sent_at: string | null
          status: string
          test_mode: boolean
        }
        Insert: {
          account_id?: number
          conversation_id?: string | null
          created_at?: string
          error_message?: string | null
          event_id?: string | null
          event_kind?: string
          event_name?: string | null
          id?: string
          meeting_id?: string | null
          organization_id?: string | null
          request_payload?: Json
          response_payload?: Json
          sent_at?: string | null
          status?: string
          test_mode?: boolean
        }
        Update: {
          account_id?: number
          conversation_id?: string | null
          created_at?: string
          error_message?: string | null
          event_id?: string | null
          event_kind?: string
          event_name?: string | null
          id?: string
          meeting_id?: string | null
          organization_id?: string | null
          request_payload?: Json
          response_payload?: Json
          sent_at?: string | null
          status?: string
          test_mode?: boolean
        }
        Relationships: []
      }
      n8n_chat_histories: {
        Row: {
          archive_changed_at: string
          archived_at: string
          bre_project_id: string | null
          channel: string | null
          contact_id: string | null
          content: string | null
          conversation_id: string | null
          created_at: string
          email: string | null
          full_name: string | null
          id: number
          message: Json | null
          metadata: Json
          organization_id: string | null
          phone: string | null
          pipeline_stage: string | null
          profile_url: string | null
          role: string | null
          session_id: string | null
        }
        Insert: {
          archive_changed_at?: string
          archived_at?: string
          bre_project_id?: string | null
          channel?: string | null
          contact_id?: string | null
          content?: string | null
          conversation_id?: string | null
          created_at: string
          email?: string | null
          full_name?: string | null
          id: number
          message?: Json | null
          metadata?: Json
          organization_id?: string | null
          phone?: string | null
          pipeline_stage?: string | null
          profile_url?: string | null
          role?: string | null
          session_id?: string | null
        }
        Update: {
          archive_changed_at?: string
          archived_at?: string
          bre_project_id?: string | null
          channel?: string | null
          contact_id?: string | null
          content?: string | null
          conversation_id?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: number
          message?: Json | null
          metadata?: Json
          organization_id?: string | null
          phone?: string | null
          pipeline_stage?: string | null
          profile_url?: string | null
          role?: string | null
          session_id?: string | null
        }
        Relationships: []
      }
      n8n_error_logs: {
        Row: {
          archive_changed_at: string
          archived_at: string
          bre_project_id: string | null
          conversation_id: string | null
          created_at: string
          error_message: string
          error_payload: Json
          id: string
          node_name: string | null
          organization_id: string | null
          severity: string
          workflow_name: string | null
        }
        Insert: {
          archive_changed_at?: string
          archived_at?: string
          bre_project_id?: string | null
          conversation_id?: string | null
          created_at: string
          error_message: string
          error_payload?: Json
          id: string
          node_name?: string | null
          organization_id?: string | null
          severity?: string
          workflow_name?: string | null
        }
        Update: {
          archive_changed_at?: string
          archived_at?: string
          bre_project_id?: string | null
          conversation_id?: string | null
          created_at?: string
          error_message?: string
          error_payload?: Json
          id?: string
          node_name?: string | null
          organization_id?: string | null
          severity?: string
          workflow_name?: string | null
        }
        Relationships: []
      }
      n8n_followups_sent: {
        Row: {
          archive_changed_at: string
          archived_at: string
          bre_project_id: string | null
          channel: string | null
          contact_id: string | null
          conversation_id: string
          error_message: string | null
          followup_key: string
          id: string
          metadata: Json
          organization_id: string | null
          sent_at: string
          skip_reason: string | null
          status: string | null
        }
        Insert: {
          archive_changed_at?: string
          archived_at?: string
          bre_project_id?: string | null
          channel?: string | null
          contact_id?: string | null
          conversation_id: string
          error_message?: string | null
          followup_key: string
          id: string
          metadata?: Json
          organization_id?: string | null
          sent_at: string
          skip_reason?: string | null
          status?: string | null
        }
        Update: {
          archive_changed_at?: string
          archived_at?: string
          bre_project_id?: string | null
          channel?: string | null
          contact_id?: string | null
          conversation_id?: string
          error_message?: string | null
          followup_key?: string
          id?: string
          metadata?: Json
          organization_id?: string | null
          sent_at?: string
          skip_reason?: string | null
          status?: string | null
        }
        Relationships: []
      }
      qa_conversation_fixtures: {
        Row: {
          fixture_key: string
          fixture_payload: Json
          isolated_at: string
          isolation_reason: string
          organization_id: string
          original_chatwoot_conversation_id: number | null
        }
        Insert: {
          fixture_key: string
          fixture_payload: Json
          isolated_at?: string
          isolation_reason: string
          organization_id: string
          original_chatwoot_conversation_id?: number | null
        }
        Update: {
          fixture_key?: string
          fixture_payload?: Json
          isolated_at?: string
          isolation_reason?: string
          organization_id?: string
          original_chatwoot_conversation_id?: number | null
        }
        Relationships: []
      }
      raw_ingest_v2: {
        Row: {
          chatwoot_entity_id: number | null
          endpoint_name: string
          entity_type: string | null
          event_name: string | null
          fetched_at: string
          id: number
          organization_id: string
          payload: Json
          processed: boolean
          processing_error: string | null
          source_type: string
        }
        Insert: {
          chatwoot_entity_id?: number | null
          endpoint_name: string
          entity_type?: string | null
          event_name?: string | null
          fetched_at?: string
          id?: number
          organization_id: string
          payload: Json
          processed?: boolean
          processing_error?: string | null
          source_type: string
        }
        Update: {
          chatwoot_entity_id?: number | null
          endpoint_name?: string
          entity_type?: string | null
          event_name?: string | null
          fetched_at?: string
          id?: number
          organization_id?: string
          payload?: Json
          processed?: boolean
          processing_error?: string | null
          source_type?: string
        }
        Relationships: []
      }
      reporting_events_v2: {
        Row: {
          chatwoot_account_id: number | null
          chatwoot_conversation_id: number | null
          chatwoot_inbox_id: number | null
          chatwoot_reporting_event_id: number
          chatwoot_user_id: number | null
          created_at: string
          created_at_chatwoot: string | null
          event_end_time: string | null
          event_start_time: string | null
          name: string | null
          organization_id: string
          raw_payload: Json
          updated_at_chatwoot: string | null
          value: number | null
          value_in_business_hours: number | null
        }
        Insert: {
          chatwoot_account_id?: number | null
          chatwoot_conversation_id?: number | null
          chatwoot_inbox_id?: number | null
          chatwoot_reporting_event_id: number
          chatwoot_user_id?: number | null
          created_at?: string
          created_at_chatwoot?: string | null
          event_end_time?: string | null
          event_start_time?: string | null
          name?: string | null
          organization_id: string
          raw_payload?: Json
          updated_at_chatwoot?: string | null
          value?: number | null
          value_in_business_hours?: number | null
        }
        Update: {
          chatwoot_account_id?: number | null
          chatwoot_conversation_id?: number | null
          chatwoot_inbox_id?: number | null
          chatwoot_reporting_event_id?: number
          chatwoot_user_id?: number | null
          created_at?: string
          created_at_chatwoot?: string | null
          event_end_time?: string | null
          event_start_time?: string | null
          name?: string | null
          organization_id?: string
          raw_payload?: Json
          updated_at_chatwoot?: string | null
          value?: number | null
          value_in_business_hours?: number | null
        }
        Relationships: []
      }
      scheduled_appointments: {
        Row: {
          age: number | null
          agency: string | null
          appointment_date: string
          appointment_time: string
          appointment_timezone: string | null
          archive_changed_at: string
          archived_at: string
          bre_project_id: string | null
          business_timezone: string | null
          city: string | null
          contact_id: string | null
          conversation_id: string | null
          created_at: string
          email: string | null
          full_name: string | null
          id: string
          identification: string | null
          lead_payment_intent_id: string | null
          meeting_id: string | null
          meeting_link: string | null
          metadata: Json
          organization_id: string | null
          phone: string | null
          pre_meeting_email_sent_at: string | null
          pre_meeting_email_status: string | null
          product: string | null
          reminder_5h_sent_at: string | null
          reminder_5h_status: string | null
          requester_timezone: string | null
          source_channel: string | null
          status: string
          updated_at: string
        }
        Insert: {
          age?: number | null
          agency?: string | null
          appointment_date: string
          appointment_time: string
          appointment_timezone?: string | null
          archive_changed_at?: string
          archived_at?: string
          bre_project_id?: string | null
          business_timezone?: string | null
          city?: string | null
          contact_id?: string | null
          conversation_id?: string | null
          created_at: string
          email?: string | null
          full_name?: string | null
          id: string
          identification?: string | null
          lead_payment_intent_id?: string | null
          meeting_id?: string | null
          meeting_link?: string | null
          metadata?: Json
          organization_id?: string | null
          phone?: string | null
          pre_meeting_email_sent_at?: string | null
          pre_meeting_email_status?: string | null
          product?: string | null
          reminder_5h_sent_at?: string | null
          reminder_5h_status?: string | null
          requester_timezone?: string | null
          source_channel?: string | null
          status?: string
          updated_at: string
        }
        Update: {
          age?: number | null
          agency?: string | null
          appointment_date?: string
          appointment_time?: string
          appointment_timezone?: string | null
          archive_changed_at?: string
          archived_at?: string
          bre_project_id?: string | null
          business_timezone?: string | null
          city?: string | null
          contact_id?: string | null
          conversation_id?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          identification?: string | null
          lead_payment_intent_id?: string | null
          meeting_id?: string | null
          meeting_link?: string | null
          metadata?: Json
          organization_id?: string | null
          phone?: string | null
          pre_meeting_email_sent_at?: string | null
          pre_meeting_email_status?: string | null
          product?: string | null
          reminder_5h_sent_at?: string | null
          reminder_5h_status?: string | null
          requester_timezone?: string | null
          source_channel?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      sync_cursor_v2: {
        Row: {
          chatwoot_account_id: number | null
          cursor_name: string
          cursor_payload: Json
          last_since_ts: string | null
          last_until_ts: string | null
          organization_id: string
          updated_at: string
        }
        Insert: {
          chatwoot_account_id?: number | null
          cursor_name: string
          cursor_payload?: Json
          last_since_ts?: string | null
          last_until_ts?: string | null
          organization_id: string
          updated_at?: string
        }
        Update: {
          chatwoot_account_id?: number | null
          cursor_name?: string
          cursor_payload?: Json
          last_since_ts?: string | null
          last_until_ts?: string | null
          organization_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      sync_runs_v2: {
        Row: {
          chatwoot_account_id: number | null
          created_at: string
          error_message: string | null
          finished_at: string | null
          id: number
          organization_id: string
          started_at: string
          stats: Json
          status: string
          sync_type: string
        }
        Insert: {
          chatwoot_account_id?: number | null
          created_at?: string
          error_message?: string | null
          finished_at?: string | null
          id?: number
          organization_id: string
          started_at?: string
          stats?: Json
          status?: string
          sync_type: string
        }
        Update: {
          chatwoot_account_id?: number | null
          created_at?: string
          error_message?: string | null
          finished_at?: string | null
          id?: number
          organization_id?: string
          started_at?: string
          stats?: Json
          status?: string
          sync_type?: string
        }
        Relationships: []
      }
      teams_v2: {
        Row: {
          allow_auto_assign: boolean | null
          chatwoot_account_id: number | null
          chatwoot_team_id: number
          created_at: string
          description: string | null
          is_member: boolean | null
          name: string | null
          organization_id: string
          raw_payload: Json
          updated_at: string
        }
        Insert: {
          allow_auto_assign?: boolean | null
          chatwoot_account_id?: number | null
          chatwoot_team_id: number
          created_at?: string
          description?: string | null
          is_member?: boolean | null
          name?: string | null
          organization_id: string
          raw_payload?: Json
          updated_at?: string
        }
        Update: {
          allow_auto_assign?: boolean | null
          chatwoot_account_id?: number | null
          chatwoot_team_id?: number
          created_at?: string
          description?: string | null
          is_member?: boolean | null
          name?: string | null
          organization_id?: string
          raw_payload?: Json
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      commercial_audit_events_v2: {
        Row: {
          attribute_key: string | null
          business_impact: string | null
          change_source: string | null
          changed_at: string | null
          chatwoot_conversation_id: number | null
          current_value: Json | null
          detected_at: string | null
          event_key: string | null
          event_type: string | null
          field_name: string | null
          historical_value: Json | null
          id: number | null
          organization_id: string | null
          previous_value: Json | null
          raw_payload: Json | null
        }
        Relationships: []
      }
    }
    Functions: {
      catalog_text_key: { Args: { value: string }; Returns: string }
      get_dashboard_freshness_evidence: {
        Args: { p_organization_id: string }
        Returns: Json
      }
      jsonb_text_array: { Args: { value: Json }; Returns: string[] }
      mark_conversation_source_deleted: {
        Args: {
          p_chatwoot_account_id: number
          p_chatwoot_conversation_id: number
          p_organization_id: string
          p_reason?: string
        }
        Returns: boolean
      }
      merge_text_arrays: {
        Args: { left_values: string[]; right_values: string[] }
        Returns: string[]
      }
      reconcile_conversation_inventory: {
        Args: {
          p_chatwoot_account_id: number
          p_organization_id: string
          p_run_id?: number
          p_scan_complete: boolean
          p_seen_conversation_ids: number[]
        }
        Returns: Json
      }
      save_manual_sale_v2: {
        Args: {
          p_agencia: string
          p_cedula: string
          p_celular: string
          p_chatwoot_account_id: number
          p_contact_id: number
          p_conversation_id: number
          p_external_lead_id: string
          p_fecha_monto_operacion: string
          p_identity_key: string
          p_monto_operacion_numero: number
          p_monto_operacion_raw: string
          p_nombre_completo: string
          p_organization_id: string
          p_responsable: string
          p_target_label: string
          p_user_id: string
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      approval_requests: {
        Row: {
          action_type: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_step_up_challenge_id: string | null
          evidence: Json | null
          executed_at: string | null
          execution_error: string | null
          execution_result: Json | null
          expires_at: string
          id: string
          payload: Json
          payload_hash: string
          reason: string
          request_step_up_challenge_id: string | null
          requested_by: string
          resource_id: string | null
          resource_type: string | null
          risk_level: string
          self_approved_bootstrap: boolean
          status: string
          updated_at: string
        }
        Insert: {
          action_type: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_step_up_challenge_id?: string | null
          evidence?: Json | null
          executed_at?: string | null
          execution_error?: string | null
          execution_result?: Json | null
          expires_at?: string
          id?: string
          payload: Json
          payload_hash: string
          reason: string
          request_step_up_challenge_id?: string | null
          requested_by: string
          resource_id?: string | null
          resource_type?: string | null
          risk_level?: string
          self_approved_bootstrap?: boolean
          status?: string
          updated_at?: string
        }
        Update: {
          action_type?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_step_up_challenge_id?: string | null
          evidence?: Json | null
          executed_at?: string | null
          execution_error?: string | null
          execution_result?: Json | null
          expires_at?: string
          id?: string
          payload?: Json
          payload_hash?: string
          reason?: string
          request_step_up_challenge_id?: string | null
          requested_by?: string
          resource_id?: string | null
          resource_type?: string | null
          risk_level?: string
          self_approved_bootstrap?: boolean
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "approval_requests_decision_step_up_challenge_id_fkey"
            columns: ["decision_step_up_challenge_id"]
            isOneToOne: false
            referencedRelation: "step_up_challenges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approval_requests_request_step_up_challenge_id_fkey"
            columns: ["request_step_up_challenge_id"]
            isOneToOne: false
            referencedRelation: "step_up_challenges"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_incidents: {
        Row: {
          conversation_id: string
          created_at: string
          detail: string | null
          id: string
          kind: string
          organization_id: string
        }
        Insert: {
          conversation_id: string
          created_at?: string
          detail?: string | null
          id?: string
          kind: string
          organization_id: string
        }
        Update: {
          conversation_id?: string
          created_at?: string
          detail?: string | null
          id?: string
          kind?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assistant_incidents_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_events: {
        Row: {
          action: string
          actor_user_id: string | null
          approval_request_id: string | null
          correlation_id: string | null
          created_at: string
          id: string
          ip: unknown
          new_value: Json | null
          organization_id: string | null
          previous_value: Json | null
          reason: string | null
          resource_id: string | null
          resource_type: string | null
          result: string
          risk_level: string
          user_agent: string | null
        }
        Insert: {
          action: string
          actor_user_id?: string | null
          approval_request_id?: string | null
          correlation_id?: string | null
          created_at?: string
          id?: string
          ip?: unknown
          new_value?: Json | null
          organization_id?: string | null
          previous_value?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_type?: string | null
          result?: string
          risk_level?: string
          user_agent?: string | null
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          approval_request_id?: string | null
          correlation_id?: string | null
          created_at?: string
          id?: string
          ip?: unknown
          new_value?: Json | null
          organization_id?: string | null
          previous_value?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_type?: string | null
          result?: string
          risk_level?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_appointment_decisions: {
        Row: {
          appointment_id: string
          booked_at: string
          chatwoot_conversation_id: number
          decided_at: string
          decision: string
          evidence: Json
          organization_id: string
          related_appointment_id: string | null
          related_billing_id: number | null
        }
        Insert: {
          appointment_id: string
          booked_at: string
          chatwoot_conversation_id: number
          decided_at?: string
          decision: string
          evidence?: Json
          organization_id: string
          related_appointment_id?: string | null
          related_billing_id?: number | null
        }
        Update: {
          appointment_id?: string
          booked_at?: string
          chatwoot_conversation_id?: number
          decided_at?: string
          decision?: string
          evidence?: Json
          organization_id?: string
          related_appointment_id?: string | null
          related_billing_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "billing_appointment_decisions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_charge_attempts: {
        Row: {
          attempt_number: number
          billing_period_id: string
          created_at: string
          error_message: string | null
          executed_at: string | null
          failure_class: string | null
          id: string
          metadata: Json
          organization_id: string
          payment_intent_id: string
          provider_code: string | null
          provider_reference: string | null
          result: string
          scheduled_for: string
          updated_at: string
        }
        Insert: {
          attempt_number: number
          billing_period_id: string
          created_at?: string
          error_message?: string | null
          executed_at?: string | null
          failure_class?: string | null
          id?: string
          metadata?: Json
          organization_id: string
          payment_intent_id: string
          provider_code?: string | null
          provider_reference?: string | null
          result?: string
          scheduled_for: string
          updated_at?: string
        }
        Update: {
          attempt_number?: number
          billing_period_id?: string
          created_at?: string
          error_message?: string | null
          executed_at?: string | null
          failure_class?: string | null
          id?: string
          metadata?: Json
          organization_id?: string
          payment_intent_id?: string
          provider_code?: string | null
          provider_reference?: string | null
          result?: string
          scheduled_for?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_charge_attempts_billing_period_id_fkey"
            columns: ["billing_period_id"]
            isOneToOne: false
            referencedRelation: "organization_billing_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_charge_attempts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_charge_attempts_payment_intent_id_fkey"
            columns: ["payment_intent_id"]
            isOneToOne: false
            referencedRelation: "payment_intents"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_collection_case_notes: {
        Row: {
          author_id: string | null
          collection_case_id: string
          created_at: string
          id: string
          note: string
        }
        Insert: {
          author_id?: string | null
          collection_case_id: string
          created_at?: string
          id?: string
          note: string
        }
        Update: {
          author_id?: string | null
          collection_case_id?: string
          created_at?: string
          id?: string
          note?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_collection_case_notes_collection_case_id_fkey"
            columns: ["collection_case_id"]
            isOneToOne: false
            referencedRelation: "billing_collection_cases"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_collection_cases: {
        Row: {
          assigned_to: string | null
          billing_period_id: string
          created_at: string
          id: string
          metadata: Json
          next_action_at: string | null
          organization_id: string
          priority: string
          resolution: string | null
          resolved_at: string | null
          stage: string
          status: string
          updated_at: string
        }
        Insert: {
          assigned_to?: string | null
          billing_period_id: string
          created_at?: string
          id?: string
          metadata?: Json
          next_action_at?: string | null
          organization_id: string
          priority?: string
          resolution?: string | null
          resolved_at?: string | null
          stage: string
          status?: string
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          billing_period_id?: string
          created_at?: string
          id?: string
          metadata?: Json
          next_action_at?: string | null
          organization_id?: string
          priority?: string
          resolution?: string | null
          resolved_at?: string | null
          stage?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_collection_cases_billing_period_id_fkey"
            columns: ["billing_period_id"]
            isOneToOne: false
            referencedRelation: "organization_billing_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_collection_cases_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_discounts: {
        Row: {
          applies_to: string
          code: string | null
          created_at: string
          discount_type: string
          ends_at: string | null
          id: string
          is_active: boolean
          label: string
          max_redemptions: number | null
          metadata: Json
          onboarding_fee_option_code: string | null
          onboarding_fee_overrides: Json | null
          onboarding_price_usd: number | null
          plan_leads_overrides: Json | null
          recurring_discount_scope: string
          recurring_ends_at: string | null
          recurring_plan_discount_percent: number
          redeemed_count: number
          starts_at: string | null
          updated_at: string
          value: number
        }
        Insert: {
          applies_to?: string
          code?: string | null
          created_at?: string
          discount_type: string
          ends_at?: string | null
          id?: string
          is_active?: boolean
          label: string
          max_redemptions?: number | null
          metadata?: Json
          onboarding_fee_option_code?: string | null
          onboarding_fee_overrides?: Json | null
          onboarding_price_usd?: number | null
          plan_leads_overrides?: Json | null
          recurring_discount_scope?: string
          recurring_ends_at?: string | null
          recurring_plan_discount_percent?: number
          redeemed_count?: number
          starts_at?: string | null
          updated_at?: string
          value: number
        }
        Update: {
          applies_to?: string
          code?: string | null
          created_at?: string
          discount_type?: string
          ends_at?: string | null
          id?: string
          is_active?: boolean
          label?: string
          max_redemptions?: number | null
          metadata?: Json
          onboarding_fee_option_code?: string | null
          onboarding_fee_overrides?: Json | null
          onboarding_price_usd?: number | null
          plan_leads_overrides?: Json | null
          recurring_discount_scope?: string
          recurring_ends_at?: string | null
          recurring_plan_discount_percent?: number
          redeemed_count?: number
          starts_at?: string | null
          updated_at?: string
          value?: number
        }
        Relationships: []
      }
      billing_dunning_holds: {
        Row: {
          billing_period_id: string
          created_at: string
          created_by: string | null
          expires_at: string | null
          hold_type: string
          id: string
          metadata: Json
          organization_id: string
          reason: string
          release_reason: string | null
          released_at: string | null
          released_by: string | null
          starts_at: string
          status: string
          updated_at: string
        }
        Insert: {
          billing_period_id: string
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          hold_type: string
          id?: string
          metadata?: Json
          organization_id: string
          reason: string
          release_reason?: string | null
          released_at?: string | null
          released_by?: string | null
          starts_at?: string
          status?: string
          updated_at?: string
        }
        Update: {
          billing_period_id?: string
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          hold_type?: string
          id?: string
          metadata?: Json
          organization_id?: string
          reason?: string
          release_reason?: string | null
          released_at?: string | null
          released_by?: string | null
          starts_at?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_dunning_holds_billing_period_id_fkey"
            columns: ["billing_period_id"]
            isOneToOne: false
            referencedRelation: "organization_billing_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_dunning_holds_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_inbound_messages: {
        Row: {
          attachment_count: number
          billing_period_id: string | null
          content_hash: string | null
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          metadata: Json
          notification_delivery_id: string | null
          organization_id: string | null
          payment_intent_id: string | null
          processed_at: string | null
          provider: string
          provider_email_id: string
          provider_event_id: string
          received_at: string
          recipient_email: string | null
          sender_email: string | null
          status: string
          subject: string | null
          total_attachment_bytes: number
        }
        Insert: {
          attachment_count?: number
          billing_period_id?: string | null
          content_hash?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json
          notification_delivery_id?: string | null
          organization_id?: string | null
          payment_intent_id?: string | null
          processed_at?: string | null
          provider?: string
          provider_email_id: string
          provider_event_id: string
          received_at?: string
          recipient_email?: string | null
          sender_email?: string | null
          status?: string
          subject?: string | null
          total_attachment_bytes?: number
        }
        Update: {
          attachment_count?: number
          billing_period_id?: string | null
          content_hash?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json
          notification_delivery_id?: string | null
          organization_id?: string | null
          payment_intent_id?: string | null
          processed_at?: string | null
          provider?: string
          provider_email_id?: string
          provider_event_id?: string
          received_at?: string
          recipient_email?: string | null
          sender_email?: string | null
          status?: string
          subject?: string | null
          total_attachment_bytes?: number
        }
        Relationships: [
          {
            foreignKeyName: "billing_inbound_messages_billing_period_id_fkey"
            columns: ["billing_period_id"]
            isOneToOne: false
            referencedRelation: "organization_billing_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_inbound_messages_notification_delivery_id_fkey"
            columns: ["notification_delivery_id"]
            isOneToOne: false
            referencedRelation: "billing_notification_deliveries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_inbound_messages_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_inbound_messages_payment_intent_id_fkey"
            columns: ["payment_intent_id"]
            isOneToOne: false
            referencedRelation: "payment_intents"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_notification_deliveries: {
        Row: {
          attempt_count: number
          billing_period_id: string | null
          bounced_at: string | null
          channel: string
          complained_at: string | null
          created_at: string
          cycle_due_at: string
          delivered_at: string | null
          event_code: string
          fallback_email: string | null
          id: string
          idempotency_key: string
          last_error: string | null
          locked_at: string | null
          next_attempt_at: string | null
          one_time_charge_id: string | null
          organization_id: string
          payload: Json
          payment_rail: string
          provider_event_id: string | null
          recipient_email: string
          recipient_source: string
          reply_token_expires_at: string | null
          reply_token_hash: string | null
          resend_email_id: string | null
          scheduled_for: string
          sent_at: string | null
          status: string
          subject: string | null
          template_code: string
          template_version: number
          updated_at: string
        }
        Insert: {
          attempt_count?: number
          billing_period_id?: string | null
          bounced_at?: string | null
          channel?: string
          complained_at?: string | null
          created_at?: string
          cycle_due_at: string
          delivered_at?: string | null
          event_code: string
          fallback_email?: string | null
          id?: string
          idempotency_key: string
          last_error?: string | null
          locked_at?: string | null
          next_attempt_at?: string | null
          one_time_charge_id?: string | null
          organization_id: string
          payload?: Json
          payment_rail?: string
          provider_event_id?: string | null
          recipient_email: string
          recipient_source?: string
          reply_token_expires_at?: string | null
          reply_token_hash?: string | null
          resend_email_id?: string | null
          scheduled_for?: string
          sent_at?: string | null
          status?: string
          subject?: string | null
          template_code: string
          template_version?: number
          updated_at?: string
        }
        Update: {
          attempt_count?: number
          billing_period_id?: string | null
          bounced_at?: string | null
          channel?: string
          complained_at?: string | null
          created_at?: string
          cycle_due_at?: string
          delivered_at?: string | null
          event_code?: string
          fallback_email?: string | null
          id?: string
          idempotency_key?: string
          last_error?: string | null
          locked_at?: string | null
          next_attempt_at?: string | null
          one_time_charge_id?: string | null
          organization_id?: string
          payload?: Json
          payment_rail?: string
          provider_event_id?: string | null
          recipient_email?: string
          recipient_source?: string
          reply_token_expires_at?: string | null
          reply_token_hash?: string | null
          resend_email_id?: string | null
          scheduled_for?: string
          sent_at?: string | null
          status?: string
          subject?: string | null
          template_code?: string
          template_version?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_notification_deliveries_billing_period_id_fkey"
            columns: ["billing_period_id"]
            isOneToOne: false
            referencedRelation: "organization_billing_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_notification_deliveries_one_time_charge_id_fkey"
            columns: ["one_time_charge_id"]
            isOneToOne: false
            referencedRelation: "organization_one_time_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_notification_deliveries_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_qualified_leads: {
        Row: {
          appointment_id: string | null
          chatwoot_account_id: number
          chatwoot_conversation_id: number
          created_at: string
          evidence: Json
          first_qualified_at: string
          id: number
          organization_id: string
          qualification_event_id: number | null
          rule_source: string
          sql_event_id: string | null
        }
        Insert: {
          appointment_id?: string | null
          chatwoot_account_id: number
          chatwoot_conversation_id: number
          created_at?: string
          evidence?: Json
          first_qualified_at: string
          id?: never
          organization_id: string
          qualification_event_id?: number | null
          rule_source?: string
          sql_event_id?: string | null
        }
        Update: {
          appointment_id?: string | null
          chatwoot_account_id?: number
          chatwoot_conversation_id?: number
          created_at?: string
          evidence?: Json
          first_qualified_at?: string
          id?: never
          organization_id?: string
          qualification_event_id?: number | null
          rule_source?: string
          sql_event_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "billing_qualified_leads_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_qualified_leads_qualification_event_id_fkey"
            columns: ["qualification_event_id"]
            isOneToOne: false
            referencedRelation: "qualification_billing_events"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_settings: {
        Row: {
          is_public: boolean
          key: string
          updated_at: string
          value: Json
        }
        Insert: {
          is_public?: boolean
          key: string
          updated_at?: string
          value: Json
        }
        Update: {
          is_public?: boolean
          key?: string
          updated_at?: string
          value?: Json
        }
        Relationships: []
      }
      billing_sql_decisions: {
        Row: {
          chatwoot_conversation_id: number
          decided_at: string
          decision: string
          evidence: Json
          organization_id: string
          qualified_at: string
          related_billing_id: number | null
          rule_code: string
          sql_event_id: string
        }
        Insert: {
          chatwoot_conversation_id: number
          decided_at?: string
          decision: string
          evidence?: Json
          organization_id: string
          qualified_at: string
          related_billing_id?: number | null
          rule_code: string
          sql_event_id: string
        }
        Update: {
          chatwoot_conversation_id?: number
          decided_at?: string
          decision?: string
          evidence?: Json
          organization_id?: string
          qualified_at?: string
          related_billing_id?: number | null
          rule_code?: string
          sql_event_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_sql_decisions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      bot_event_deliveries: {
        Row: {
          attempts: number
          chatwoot_conversation_id: number | null
          chatwoot_message_id: number
          created_at: string
          delivered_at: string | null
          execution_claimed_at: string | null
          id: string
          last_error: string | null
          last_http_status: number | null
          lease_until: string | null
          next_attempt_at: string
          organization_id: string
          payload: Json
          status: string
          updated_at: string
          workflow_key: string
        }
        Insert: {
          attempts?: number
          chatwoot_conversation_id?: number | null
          chatwoot_message_id: number
          created_at?: string
          delivered_at?: string | null
          execution_claimed_at?: string | null
          id?: string
          last_error?: string | null
          last_http_status?: number | null
          lease_until?: string | null
          next_attempt_at?: string
          organization_id: string
          payload: Json
          status?: string
          updated_at?: string
          workflow_key: string
        }
        Update: {
          attempts?: number
          chatwoot_conversation_id?: number | null
          chatwoot_message_id?: number
          created_at?: string
          delivered_at?: string | null
          execution_claimed_at?: string | null
          id?: string
          last_error?: string | null
          last_http_status?: number | null
          lease_until?: string | null
          next_attempt_at?: string
          organization_id?: string
          payload?: Json
          status?: string
          updated_at?: string
          workflow_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "bot_event_deliveries_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      break_glass_grants: {
        Row: {
          capability: string
          created_at: string
          expires_at: string
          id: string
          reason: string
          review_notes: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          revoke_reason: string | null
          revoked_at: string | null
          revoked_by: string | null
          started_at: string
          user_id: string
        }
        Insert: {
          capability: string
          created_at?: string
          expires_at: string
          id?: string
          reason: string
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          revoke_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          started_at?: string
          user_id: string
        }
        Update: {
          capability?: string
          created_at?: string
          expires_at?: string
          id?: string
          reason?: string
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          revoke_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          started_at?: string
          user_id?: string
        }
        Relationships: []
      }
      campaign_email_assets: {
        Row: {
          content_type: string
          created_at: string
          created_by: string | null
          id: string
          organization_id: string
          public_url: string
          size_bytes: number
          storage_path: string
        }
        Insert: {
          content_type: string
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id: string
          public_url: string
          size_bytes: number
          storage_path: string
        }
        Update: {
          content_type?: string
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id?: string
          public_url?: string
          size_bytes?: number
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_email_assets_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_email_test_sends: {
        Row: {
          id: string
          organization_id: string
          sent_at: string
          sent_by: string | null
          template_id: string | null
          to_email: string
        }
        Insert: {
          id?: string
          organization_id: string
          sent_at?: string
          sent_by?: string | null
          template_id?: string | null
          to_email: string
        }
        Update: {
          id?: string
          organization_id?: string
          sent_at?: string
          sent_by?: string | null
          template_id?: string | null
          to_email?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_email_test_sends_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_email_test_sends_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "email_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_imports: {
        Row: {
          campaign_id: string
          columns: Json
          consent_attested_at: string | null
          consent_attested_by: string | null
          created_at: string
          created_by: string | null
          default_calling_code: string
          duplicate_rows: number
          email_column: string
          excluded_rows: number
          file_name: string
          id: string
          invalid_rows: number
          name_column: string
          organization_id: string
          phone_column: string
          total_rows: number
          valid_rows: number
        }
        Insert: {
          campaign_id: string
          columns?: Json
          consent_attested_at?: string | null
          consent_attested_by?: string | null
          created_at?: string
          created_by?: string | null
          default_calling_code?: string
          duplicate_rows?: number
          email_column?: string
          excluded_rows?: number
          file_name?: string
          id?: string
          invalid_rows?: number
          name_column?: string
          organization_id: string
          phone_column?: string
          total_rows?: number
          valid_rows?: number
        }
        Update: {
          campaign_id?: string
          columns?: Json
          consent_attested_at?: string | null
          consent_attested_by?: string | null
          created_at?: string
          created_by?: string | null
          default_calling_code?: string
          duplicate_rows?: number
          email_column?: string
          excluded_rows?: number
          file_name?: string
          id?: string
          invalid_rows?: number
          name_column?: string
          organization_id?: string
          phone_column?: string
          total_rows?: number
          valid_rows?: number
        }
        Relationships: [
          {
            foreignKeyName: "campaign_imports_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_imports_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_recipients: {
        Row: {
          advisor_route_attempts: number
          advisor_route_claimed_at: string | null
          advisor_route_outcome: string | null
          advisor_route_state: string | null
          advisor_routed_at: string | null
          attempts: number
          batch_number: number
          campaign_id: string
          channel: string
          chatwoot_contact_id: number | null
          chatwoot_conversation_id: number | null
          claimed_at: string | null
          cost_category: string | null
          cost_country_code: string | null
          cost_price_id: string | null
          cost_usd: number | null
          created_at: string
          display_name: string
          email: string | null
          error_message: string | null
          first_reply_preview: string | null
          id: string
          import_id: string | null
          organization_id: string
          phone_e164: string | null
          provider_message_id: string | null
          rendered_text: string | null
          replied_at: string | null
          reply_conversation_id: number | null
          scheduled_for: string | null
          sent_at: string | null
          skip_reason: string | null
          source_data: Json
          status: string
          unsubscribed_at: string | null
          updated_at: string
        }
        Insert: {
          advisor_route_attempts?: number
          advisor_route_claimed_at?: string | null
          advisor_route_outcome?: string | null
          advisor_route_state?: string | null
          advisor_routed_at?: string | null
          attempts?: number
          batch_number?: number
          campaign_id: string
          channel?: string
          chatwoot_contact_id?: number | null
          chatwoot_conversation_id?: number | null
          claimed_at?: string | null
          cost_category?: string | null
          cost_country_code?: string | null
          cost_price_id?: string | null
          cost_usd?: number | null
          created_at?: string
          display_name?: string
          email?: string | null
          error_message?: string | null
          first_reply_preview?: string | null
          id?: string
          import_id?: string | null
          organization_id: string
          phone_e164?: string | null
          provider_message_id?: string | null
          rendered_text?: string | null
          replied_at?: string | null
          reply_conversation_id?: number | null
          scheduled_for?: string | null
          sent_at?: string | null
          skip_reason?: string | null
          source_data?: Json
          status?: string
          unsubscribed_at?: string | null
          updated_at?: string
        }
        Update: {
          advisor_route_attempts?: number
          advisor_route_claimed_at?: string | null
          advisor_route_outcome?: string | null
          advisor_route_state?: string | null
          advisor_routed_at?: string | null
          attempts?: number
          batch_number?: number
          campaign_id?: string
          channel?: string
          chatwoot_contact_id?: number | null
          chatwoot_conversation_id?: number | null
          claimed_at?: string | null
          cost_category?: string | null
          cost_country_code?: string | null
          cost_price_id?: string | null
          cost_usd?: number | null
          created_at?: string
          display_name?: string
          email?: string | null
          error_message?: string | null
          first_reply_preview?: string | null
          id?: string
          import_id?: string | null
          organization_id?: string
          phone_e164?: string | null
          provider_message_id?: string | null
          rendered_text?: string | null
          replied_at?: string | null
          reply_conversation_id?: number | null
          scheduled_for?: string | null
          sent_at?: string | null
          skip_reason?: string | null
          source_data?: Json
          status?: string
          unsubscribed_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_recipients_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_recipients_cost_price_id_fkey"
            columns: ["cost_price_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_message_prices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_recipients_import_id_fkey"
            columns: ["import_id"]
            isOneToOne: false
            referencedRelation: "campaign_imports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_recipients_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_suppressions: {
        Row: {
          created_at: string
          created_by: string | null
          email: string | null
          id: string
          organization_id: string
          phone_e164: string | null
          reason: string
          source_campaign_id: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          organization_id: string
          phone_e164?: string | null
          reason?: string
          source_campaign_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          organization_id?: string
          phone_e164?: string | null
          reason?: string
          source_campaign_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "campaign_suppressions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_suppressions_source_campaign_id_fkey"
            columns: ["source_campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      campaigns: {
        Row: {
          advisor_user_id: string | null
          audience_filters: Json
          audience_source: string
          batch_interval_minutes: number
          batch_size: number
          cancelled_at: string | null
          completed_at: string | null
          conversation_request_id: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          email_snapshot: Json | null
          email_template_id: string | null
          id: string
          kind: string
          message_text: string
          name: string
          organization_id: string
          origin: string
          pause_reason: string | null
          paused_at: string | null
          reply_to: string
          scheduled_at: string | null
          sender_name: string
          started_at: string | null
          status: string
          template_id: string | null
          updated_at: string
          updated_by: string | null
          variable_mapping: Json
        }
        Insert: {
          advisor_user_id?: string | null
          audience_filters?: Json
          audience_source: string
          batch_interval_minutes?: number
          batch_size?: number
          cancelled_at?: string | null
          completed_at?: string | null
          conversation_request_id?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          email_snapshot?: Json | null
          email_template_id?: string | null
          id?: string
          kind: string
          message_text?: string
          name: string
          organization_id: string
          origin?: string
          pause_reason?: string | null
          paused_at?: string | null
          reply_to?: string
          scheduled_at?: string | null
          sender_name?: string
          started_at?: string | null
          status?: string
          template_id?: string | null
          updated_at?: string
          updated_by?: string | null
          variable_mapping?: Json
        }
        Update: {
          advisor_user_id?: string | null
          audience_filters?: Json
          audience_source?: string
          batch_interval_minutes?: number
          batch_size?: number
          cancelled_at?: string | null
          completed_at?: string | null
          conversation_request_id?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          email_snapshot?: Json | null
          email_template_id?: string | null
          id?: string
          kind?: string
          message_text?: string
          name?: string
          organization_id?: string
          origin?: string
          pause_reason?: string | null
          paused_at?: string | null
          reply_to?: string
          scheduled_at?: string | null
          sender_name?: string
          started_at?: string | null
          status?: string
          template_id?: string | null
          updated_at?: string
          updated_by?: string | null
          variable_mapping?: Json
        }
        Relationships: [
          {
            foreignKeyName: "campaigns_email_template_id_fkey"
            columns: ["email_template_id"]
            isOneToOne: false
            referencedRelation: "email_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      channel_off_notices: {
        Row: {
          chatwoot_account_id: number
          chatwoot_conversation_id: number
          chatwoot_inbox_id: number | null
          created_at: string
          detail: string | null
          id: string
          organization_id: string
          status: string
        }
        Insert: {
          chatwoot_account_id: number
          chatwoot_conversation_id: number
          chatwoot_inbox_id?: number | null
          created_at?: string
          detail?: string | null
          id?: string
          organization_id: string
          status?: string
        }
        Update: {
          chatwoot_account_id?: number
          chatwoot_conversation_id?: number
          chatwoot_inbox_id?: number | null
          created_at?: string
          detail?: string | null
          id?: string
          organization_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "channel_off_notices_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      chatwoot_test_instances: {
        Row: {
          host: string
          last_checked_at: string | null
          last_error: string | null
          unreachable_since: string | null
          updated_at: string
        }
        Insert: {
          host: string
          last_checked_at?: string | null
          last_error?: string | null
          unreachable_since?: string | null
          updated_at?: string
        }
        Update: {
          host?: string
          last_checked_at?: string | null
          last_error?: string | null
          unreachable_since?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      checkout_access_tokens: {
        Row: {
          checkout_intent_id: string
          created_at: string
          expires_at: string
          id: string
          metadata: Json
          purpose: string
          token_hash: string
          used_at: string | null
        }
        Insert: {
          checkout_intent_id: string
          created_at?: string
          expires_at: string
          id?: string
          metadata?: Json
          purpose: string
          token_hash: string
          used_at?: string | null
        }
        Update: {
          checkout_intent_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          metadata?: Json
          purpose?: string
          token_hash?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "checkout_access_tokens_checkout_intent_id_fkey"
            columns: ["checkout_intent_id"]
            isOneToOne: false
            referencedRelation: "checkout_intents"
            referencedColumns: ["id"]
          },
        ]
      }
      checkout_intents: {
        Row: {
          admin_email: string
          amount_subtotal_usd: number
          annual_discount_percent: number
          billing_cycle: string
          billing_email: string | null
          business_name: string
          checkout_kind: string
          converted_at: string | null
          converted_auth_user_id: string | null
          converted_organization_id: string | null
          created_at: string
          currency: string
          direccion: string | null
          discount_id: string | null
          discount_snapshot: Json
          expires_at: string
          id: string
          metadata: Json
          onboarding_fee_option_code: string | null
          onboarding_fee_snapshot: Json
          organization_id: string | null
          plan_code_snapshot: string
          plan_id: string
          plan_name_snapshot: string
          public_token_hash: string
          razon_social: string
          status: string
          tax_id: string
          tax_id_country: string
          tax_usd: number
          telefono: string | null
          total_amount_usd: number
          updated_at: string
        }
        Insert: {
          admin_email: string
          amount_subtotal_usd?: number
          annual_discount_percent?: number
          billing_cycle?: string
          billing_email?: string | null
          business_name: string
          checkout_kind?: string
          converted_at?: string | null
          converted_auth_user_id?: string | null
          converted_organization_id?: string | null
          created_at?: string
          currency?: string
          direccion?: string | null
          discount_id?: string | null
          discount_snapshot?: Json
          expires_at?: string
          id?: string
          metadata?: Json
          onboarding_fee_option_code?: string | null
          onboarding_fee_snapshot?: Json
          organization_id?: string | null
          plan_code_snapshot: string
          plan_id: string
          plan_name_snapshot: string
          public_token_hash: string
          razon_social: string
          status?: string
          tax_id: string
          tax_id_country?: string
          tax_usd?: number
          telefono?: string | null
          total_amount_usd?: number
          updated_at?: string
        }
        Update: {
          admin_email?: string
          amount_subtotal_usd?: number
          annual_discount_percent?: number
          billing_cycle?: string
          billing_email?: string | null
          business_name?: string
          checkout_kind?: string
          converted_at?: string | null
          converted_auth_user_id?: string | null
          converted_organization_id?: string | null
          created_at?: string
          currency?: string
          direccion?: string | null
          discount_id?: string | null
          discount_snapshot?: Json
          expires_at?: string
          id?: string
          metadata?: Json
          onboarding_fee_option_code?: string | null
          onboarding_fee_snapshot?: Json
          organization_id?: string | null
          plan_code_snapshot?: string
          plan_id?: string
          plan_name_snapshot?: string
          public_token_hash?: string
          razon_social?: string
          status?: string
          tax_id?: string
          tax_id_country?: string
          tax_usd?: number
          telefono?: string | null
          total_amount_usd?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "checkout_intents_converted_organization_id_fkey"
            columns: ["converted_organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checkout_intents_discount_id_fkey"
            columns: ["discount_id"]
            isOneToOne: false
            referencedRelation: "billing_discounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checkout_intents_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checkout_intents_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "subscription_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      cron_job_heartbeats: {
        Row: {
          consecutive_failures: number
          expected_interval_minutes: number
          job_name: string
          last_alerted_at: string | null
          last_error: string | null
          last_failure_at: string | null
          last_result: Json | null
          last_started_at: string | null
          last_success_at: string | null
          updated_at: string
        }
        Insert: {
          consecutive_failures?: number
          expected_interval_minutes: number
          job_name: string
          last_alerted_at?: string | null
          last_error?: string | null
          last_failure_at?: string | null
          last_result?: Json | null
          last_started_at?: string | null
          last_success_at?: string | null
          updated_at?: string
        }
        Update: {
          consecutive_failures?: number
          expected_interval_minutes?: number
          job_name?: string
          last_alerted_at?: string | null
          last_error?: string | null
          last_failure_at?: string | null
          last_result?: Json | null
          last_started_at?: string | null
          last_success_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      customer_service_notice_targets: {
        Row: {
          created_at: string
          notice_id: string
          organization_id: string
        }
        Insert: {
          created_at?: string
          notice_id: string
          organization_id: string
        }
        Update: {
          created_at?: string
          notice_id?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_service_notice_targets_notice_id_fkey"
            columns: ["notice_id"]
            isOneToOne: false
            referencedRelation: "customer_service_notices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_service_notice_targets_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_service_notices: {
        Row: {
          closed_at: string | null
          closed_by: string | null
          created_at: string
          id: string
          incident_id: string | null
          message: string
          notice_type: string
          published_at: string
          published_by: string
          scope: string
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          id?: string
          incident_id?: string | null
          message: string
          notice_type?: string
          published_at?: string
          published_by: string
          scope: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          id?: string
          incident_id?: string | null
          message?: string
          notice_type?: string
          published_at?: string
          published_by?: string
          scope?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_service_notices_incident_id_fkey"
            columns: ["incident_id"]
            isOneToOne: false
            referencedRelation: "provider_status_incidents"
            referencedColumns: ["id"]
          },
        ]
      }
      email_templates: {
        Row: {
          blocks: Json
          created_at: string
          created_by: string | null
          deleted_at: string | null
          design: Json
          id: string
          name: string
          organization_id: string
          preheader: string
          subject: string
          updated_at: string
          updated_by: string | null
          variables: string[]
        }
        Insert: {
          blocks?: Json
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          design?: Json
          id?: string
          name: string
          organization_id: string
          preheader?: string
          subject?: string
          updated_at?: string
          updated_by?: string | null
          variables?: string[]
        }
        Update: {
          blocks?: Json
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          design?: Json
          id?: string
          name?: string
          organization_id?: string
          preheader?: string
          subject?: string
          updated_at?: string
          updated_by?: string | null
          variables?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "email_templates_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      followup_enrollments: {
        Row: {
          channel_kind: string | null
          conversation_id: string
          created_at: string
          eligibility: Json
          end_reason: string | null
          ended_at: string | null
          enrolled_by: string | null
          exit_label: string
          expires_at: string
          history_entry_id: string | null
          id: string
          last_incoming_at: string
          on_behalf_of_user_id: string | null
          organization_id: string
          owner_user_id: string | null
          status: string
        }
        Insert: {
          channel_kind?: string | null
          conversation_id: string
          created_at?: string
          eligibility?: Json
          end_reason?: string | null
          ended_at?: string | null
          enrolled_by?: string | null
          exit_label: string
          expires_at: string
          history_entry_id?: string | null
          id?: string
          last_incoming_at: string
          on_behalf_of_user_id?: string | null
          organization_id: string
          owner_user_id?: string | null
          status?: string
        }
        Update: {
          channel_kind?: string | null
          conversation_id?: string
          created_at?: string
          eligibility?: Json
          end_reason?: string | null
          ended_at?: string | null
          enrolled_by?: string | null
          exit_label?: string
          expires_at?: string
          history_entry_id?: string | null
          id?: string
          last_incoming_at?: string
          on_behalf_of_user_id?: string | null
          organization_id?: string
          owner_user_id?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "followup_enrollments_history_entry_id_fkey"
            columns: ["history_entry_id"]
            isOneToOne: false
            referencedRelation: "lead_history_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "followup_enrollments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      help_center_events: {
        Row: {
          created_at: string
          event_name: string
          id: string
          metadata: Json
          organization_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          event_name: string
          id?: string
          metadata?: Json
          organization_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          event_name?: string
          id?: string
          metadata?: Json
          organization_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "help_center_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      help_center_settings: {
        Row: {
          created_at: string
          faqs_enabled: boolean
          id: string
          is_enabled: boolean
          minimum_published_videos: number
          support_email: string | null
          updated_at: string
          videos_enabled: boolean
        }
        Insert: {
          created_at?: string
          faqs_enabled?: boolean
          id?: string
          is_enabled?: boolean
          minimum_published_videos?: number
          support_email?: string | null
          updated_at?: string
          videos_enabled?: boolean
        }
        Update: {
          created_at?: string
          faqs_enabled?: boolean
          id?: string
          is_enabled?: boolean
          minimum_published_videos?: number
          support_email?: string | null
          updated_at?: string
          videos_enabled?: boolean
        }
        Relationships: []
      }
      help_faq_items: {
        Row: {
          answer: string
          audience_roles: string[]
          category: string
          content_version: number
          created_at: string
          display_order: number
          id: string
          last_reviewed_at: string | null
          published_at: string | null
          question: string
          related_video_id: string | null
          slug: string
          status: string
          updated_at: string
        }
        Insert: {
          answer: string
          audience_roles?: string[]
          category: string
          content_version?: number
          created_at?: string
          display_order?: number
          id?: string
          last_reviewed_at?: string | null
          published_at?: string | null
          question: string
          related_video_id?: string | null
          slug: string
          status?: string
          updated_at?: string
        }
        Update: {
          answer?: string
          audience_roles?: string[]
          category?: string
          content_version?: number
          created_at?: string
          display_order?: number
          id?: string
          last_reviewed_at?: string | null
          published_at?: string | null
          question?: string
          related_video_id?: string | null
          slug?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "help_faq_items_related_video_id_fkey"
            columns: ["related_video_id"]
            isOneToOne: false
            referencedRelation: "help_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      help_videos: {
        Row: {
          audience_roles: string[]
          category: string
          content_version: number
          created_at: string
          description: string
          display_order: number
          duration_seconds: number | null
          id: string
          is_start_here: boolean
          last_reviewed_at: string | null
          priority: string
          published_at: string | null
          slug: string
          status: string
          thumbnail_url: string | null
          title: string
          transcript: string | null
          updated_at: string
          video_url: string | null
        }
        Insert: {
          audience_roles?: string[]
          category: string
          content_version?: number
          created_at?: string
          description?: string
          display_order?: number
          duration_seconds?: number | null
          id?: string
          is_start_here?: boolean
          last_reviewed_at?: string | null
          priority?: string
          published_at?: string | null
          slug: string
          status?: string
          thumbnail_url?: string | null
          title: string
          transcript?: string | null
          updated_at?: string
          video_url?: string | null
        }
        Update: {
          audience_roles?: string[]
          category?: string
          content_version?: number
          created_at?: string
          description?: string
          display_order?: number
          duration_seconds?: number | null
          id?: string
          is_start_here?: boolean
          last_reviewed_at?: string | null
          priority?: string
          published_at?: string | null
          slug?: string
          status?: string
          thumbnail_url?: string | null
          title?: string
          transcript?: string | null
          updated_at?: string
          video_url?: string | null
        }
        Relationships: []
      }
      integration_project_ids: {
        Row: {
          bre_project_id: string | null
          business_name: string | null
          created_at: string
          external_project_id: string
          id: string
          integration: string
          metadata: Json
          organization_id: string
          status: string
          updated_at: string
        }
        Insert: {
          bre_project_id?: string | null
          business_name?: string | null
          created_at?: string
          external_project_id: string
          id?: string
          integration?: string
          metadata?: Json
          organization_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          bre_project_id?: string | null
          business_name?: string | null
          created_at?: string
          external_project_id?: string
          id?: string
          integration?: string
          metadata?: Json
          organization_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "integration_project_ids_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      internal_role_assignments: {
        Row: {
          assigned_at: string
          assigned_by: string | null
          id: string
          revoked_at: string | null
          revoked_by: string | null
          role_code: string
          user_id: string
        }
        Insert: {
          assigned_at?: string
          assigned_by?: string | null
          id?: string
          revoked_at?: string | null
          revoked_by?: string | null
          role_code: string
          user_id: string
        }
        Update: {
          assigned_at?: string
          assigned_by?: string | null
          id?: string
          revoked_at?: string | null
          revoked_by?: string | null
          role_code?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "internal_role_assignments_role_code_fkey"
            columns: ["role_code"]
            isOneToOne: false
            referencedRelation: "internal_roles"
            referencedColumns: ["role_code"]
          },
        ]
      }
      internal_roles: {
        Row: {
          created_at: string
          description_es: string
          name_es: string
          role_code: string
        }
        Insert: {
          created_at?: string
          description_es: string
          name_es: string
          role_code: string
        }
        Update: {
          created_at?: string
          description_es?: string
          name_es?: string
          role_code?: string
        }
        Relationships: []
      }
      lead_ad_attributions: {
        Row: {
          ad_id: string | null
          campaign_id: string | null
          campaign_name: string
          channel: string
          chatwoot_conversation_id: number
          first_seen_at: string
          last_seen_at: string
          name_source: string
          organization_id: string
        }
        Insert: {
          ad_id?: string | null
          campaign_id?: string | null
          campaign_name: string
          channel?: string
          chatwoot_conversation_id: number
          first_seen_at?: string
          last_seen_at?: string
          name_source: string
          organization_id: string
        }
        Update: {
          ad_id?: string | null
          campaign_id?: string | null
          campaign_name?: string
          channel?: string
          chatwoot_conversation_id?: number
          first_seen_at?: string
          last_seen_at?: string
          name_source?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_ad_attributions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_appointment_status_events: {
        Row: {
          appointment_status: string
          bre_project_id: string
          conversation_id: string
          created_at: string
          created_by: string | null
          id: string
          organization_id: string | null
          recorded_by_user_id: string | null
        }
        Insert: {
          appointment_status: string
          bre_project_id: string
          conversation_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id?: string | null
          recorded_by_user_id?: string | null
        }
        Update: {
          appointment_status?: string
          bre_project_id?: string
          conversation_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id?: string | null
          recorded_by_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lead_appointment_status_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_approval_requests: {
        Row: {
          actor_user_id: string | null
          conversation_id: string | null
          created_at: string
          decided_actor_user_id: string | null
          decided_at: string | null
          decided_by: string | null
          decision_reason: string | null
          id: string
          on_behalf_of_user_id: string | null
          organization_id: string
          payload: Json
          requester_user_id: string | null
          status: string
          type: string
          updated_at: string
        }
        Insert: {
          actor_user_id?: string | null
          conversation_id?: string | null
          created_at?: string
          decided_actor_user_id?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision_reason?: string | null
          id?: string
          on_behalf_of_user_id?: string | null
          organization_id: string
          payload?: Json
          requester_user_id?: string | null
          status?: string
          type: string
          updated_at?: string
        }
        Update: {
          actor_user_id?: string | null
          conversation_id?: string | null
          created_at?: string
          decided_actor_user_id?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision_reason?: string | null
          id?: string
          on_behalf_of_user_id?: string | null
          organization_id?: string
          payload?: Json
          requester_user_id?: string | null
          status?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_approval_requests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_assignments: {
        Row: {
          assigned_at: string
          assigned_by: string
          assigned_user_id: string | null
          bre_project_id: string | null
          closed_at: string | null
          conversation_id: string
          created_at: string
          id: string
          organization_id: string
          origin: string | null
          product_value: string | null
          routing_off_shift: boolean | null
          routing_pool: string | null
          status: string
          updated_at: string
        }
        Insert: {
          assigned_at?: string
          assigned_by?: string
          assigned_user_id?: string | null
          bre_project_id?: string | null
          closed_at?: string | null
          conversation_id: string
          created_at?: string
          id?: string
          organization_id: string
          origin?: string | null
          product_value?: string | null
          routing_off_shift?: boolean | null
          routing_pool?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          assigned_at?: string
          assigned_by?: string
          assigned_user_id?: string | null
          bre_project_id?: string | null
          closed_at?: string | null
          conversation_id?: string
          created_at?: string
          id?: string
          organization_id?: string
          origin?: string | null
          product_value?: string | null
          routing_off_shift?: boolean | null
          routing_pool?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_assignments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_attend_outcomes: {
        Row: {
          actor_user_id: string | null
          assigned_user_id: string | null
          conversation_id: string
          created_at: string
          credited_user_id: string | null
          id: string
          on_behalf_of_user_id: string | null
          organization_id: string
          outcome: string
        }
        Insert: {
          actor_user_id?: string | null
          assigned_user_id?: string | null
          conversation_id: string
          created_at?: string
          credited_user_id?: string | null
          id?: string
          on_behalf_of_user_id?: string | null
          organization_id: string
          outcome: string
        }
        Update: {
          actor_user_id?: string | null
          assigned_user_id?: string | null
          conversation_id?: string
          created_at?: string
          credited_user_id?: string | null
          id?: string
          on_behalf_of_user_id?: string | null
          organization_id?: string
          outcome?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_attend_outcomes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_attend_reminder_checks: {
        Row: {
          assigned_at: string
          assignment_id: string
          check_after: string
          organization_id: string
          threshold_hours: number
          updated_at: string
        }
        Insert: {
          assigned_at: string
          assignment_id: string
          check_after: string
          organization_id: string
          threshold_hours: number
          updated_at?: string
        }
        Update: {
          assigned_at?: string
          assignment_id?: string
          check_after?: string
          organization_id?: string
          threshold_hours?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_attend_reminder_checks_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: true
            referencedRelation: "lead_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_attend_reminder_checks_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_attend_reminders: {
        Row: {
          advisor_user_id: string | null
          assigned_at: string
          assignment_id: string
          conversation_id: string
          created_at: string
          error: string | null
          id: string
          in_shift_hours: number
          organization_id: string
          origin: string
          schedule_source: string | null
          sent_at: string | null
          status: string
          threshold_hours: number
        }
        Insert: {
          advisor_user_id?: string | null
          assigned_at: string
          assignment_id: string
          conversation_id: string
          created_at?: string
          error?: string | null
          id?: string
          in_shift_hours?: number
          organization_id: string
          origin: string
          schedule_source?: string | null
          sent_at?: string | null
          status: string
          threshold_hours: number
        }
        Update: {
          advisor_user_id?: string | null
          assigned_at?: string
          assignment_id?: string
          conversation_id?: string
          created_at?: string
          error?: string | null
          id?: string
          in_shift_hours?: number
          organization_id?: string
          origin?: string
          schedule_source?: string | null
          sent_at?: string | null
          status?: string
          threshold_hours?: number
        }
        Relationships: [
          {
            foreignKeyName: "lead_attend_reminders_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "lead_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_attend_reminders_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_availability_requests: {
        Row: {
          admin_initiated: boolean
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          distribution: Json | null
          id: string
          moved_count: number | null
          note: string | null
          organization_id: string
          requested_at: string
          status: string
          user_id: string
        }
        Insert: {
          admin_initiated?: boolean
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          distribution?: Json | null
          id?: string
          moved_count?: number | null
          note?: string | null
          organization_id: string
          requested_at?: string
          status?: string
          user_id: string
        }
        Update: {
          admin_initiated?: boolean
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          distribution?: Json | null
          id?: string
          moved_count?: number | null
          note?: string | null
          organization_id?: string
          requested_at?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_availability_requests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_file_deletion_queue: {
        Row: {
          deleted_at: string | null
          queued_at: string
          storage_path: string
        }
        Insert: {
          deleted_at?: string | null
          queued_at?: string
          storage_path: string
        }
        Update: {
          deleted_at?: string | null
          queued_at?: string
          storage_path?: string
        }
        Relationships: []
      }
      lead_history_entries: {
        Row: {
          actor_user_id: string | null
          amount: number | null
          chatwoot_contact_id: number | null
          chatwoot_synced_at: string | null
          closed_at: string
          conversation_id: string
          created_at: string
          event_date: string | null
          event_time: string | null
          exit_label: string
          id: string
          legacy_outcome_id: string | null
          on_behalf_of_user_id: string | null
          organization_id: string
          origin: string
          owner_user_id: string | null
          previous_conversation_id: string | null
          product_value: string | null
          returned_at: string | null
          returned_by: string | null
        }
        Insert: {
          actor_user_id?: string | null
          amount?: number | null
          chatwoot_contact_id?: number | null
          chatwoot_synced_at?: string | null
          closed_at?: string
          conversation_id: string
          created_at?: string
          event_date?: string | null
          event_time?: string | null
          exit_label: string
          id?: string
          legacy_outcome_id?: string | null
          on_behalf_of_user_id?: string | null
          organization_id: string
          origin: string
          owner_user_id?: string | null
          previous_conversation_id?: string | null
          product_value?: string | null
          returned_at?: string | null
          returned_by?: string | null
        }
        Update: {
          actor_user_id?: string | null
          amount?: number | null
          chatwoot_contact_id?: number | null
          chatwoot_synced_at?: string | null
          closed_at?: string
          conversation_id?: string
          created_at?: string
          event_date?: string | null
          event_time?: string | null
          exit_label?: string
          id?: string
          legacy_outcome_id?: string | null
          on_behalf_of_user_id?: string | null
          organization_id?: string
          origin?: string
          owner_user_id?: string | null
          previous_conversation_id?: string | null
          product_value?: string | null
          returned_at?: string | null
          returned_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lead_history_entries_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_human_replies: {
        Row: {
          chatwoot_message_id: number | null
          conversation_id: string
          created_at: string
          id: number
          organization_id: string
          recorded_by_user_id: string | null
          replied_at: string
          user_id: string | null
        }
        Insert: {
          chatwoot_message_id?: number | null
          conversation_id: string
          created_at?: string
          id?: never
          organization_id: string
          recorded_by_user_id?: string | null
          replied_at?: string
          user_id?: string | null
        }
        Update: {
          chatwoot_message_id?: number | null
          conversation_id?: string
          created_at?: string
          id?: never
          organization_id?: string
          recorded_by_user_id?: string | null
          replied_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lead_human_replies_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_inbox_reads: {
        Row: {
          chatwoot_conversation_id: number
          last_read_at: string
          organization_id: string
          user_id: string
        }
        Insert: {
          chatwoot_conversation_id: number
          last_read_at?: string
          organization_id: string
          user_id: string
        }
        Update: {
          chatwoot_conversation_id?: number
          last_read_at?: string
          organization_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_inbox_reads_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_payment_events: {
        Row: {
          caused_by: string
          created_at: string
          id: string
          lead_payment_intent_id: string
          metadata: Json
          new_status: string
          organization_id: string
          previous_status: string | null
          reason: string | null
        }
        Insert: {
          caused_by: string
          created_at?: string
          id?: string
          lead_payment_intent_id: string
          metadata?: Json
          new_status: string
          organization_id: string
          previous_status?: string | null
          reason?: string | null
        }
        Update: {
          caused_by?: string
          created_at?: string
          id?: string
          lead_payment_intent_id?: string
          metadata?: Json
          new_status?: string
          organization_id?: string
          previous_status?: string | null
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lead_payment_events_lead_payment_intent_id_fkey"
            columns: ["lead_payment_intent_id"]
            isOneToOne: false
            referencedRelation: "lead_payment_intents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_payment_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_payment_intents: {
        Row: {
          amount_confirmed_cents: number | null
          amount_expected_cents: number
          bank_account_snapshot: Json | null
          bre_project_id: string | null
          catalog_item_id: string | null
          claimed_at: string | null
          claimed_until: string | null
          concept: string
          contact_id: string | null
          conversation_id: string
          created_at: string
          currency: string
          expires_at: string | null
          id: string
          metadata: Json
          organization_id: string
          pay_url: string | null
          provider: string | null
          provider_reference: string | null
          reminders_sent: number
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          short_reference: string | null
          status: string
          updated_at: string
        }
        Insert: {
          amount_confirmed_cents?: number | null
          amount_expected_cents: number
          bank_account_snapshot?: Json | null
          bre_project_id?: string | null
          catalog_item_id?: string | null
          claimed_at?: string | null
          claimed_until?: string | null
          concept: string
          contact_id?: string | null
          conversation_id: string
          created_at?: string
          currency: string
          expires_at?: string | null
          id?: string
          metadata?: Json
          organization_id: string
          pay_url?: string | null
          provider?: string | null
          provider_reference?: string | null
          reminders_sent?: number
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          short_reference?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          amount_confirmed_cents?: number | null
          amount_expected_cents?: number
          bank_account_snapshot?: Json | null
          bre_project_id?: string | null
          catalog_item_id?: string | null
          claimed_at?: string | null
          claimed_until?: string | null
          concept?: string
          contact_id?: string | null
          conversation_id?: string
          created_at?: string
          currency?: string
          expires_at?: string | null
          id?: string
          metadata?: Json
          organization_id?: string
          pay_url?: string | null
          provider?: string | null
          provider_reference?: string | null
          reminders_sent?: number
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          short_reference?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_payment_intents_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_payment_proofs: {
        Row: {
          check_account_is_ours: boolean | null
          check_amount_matches: boolean | null
          check_currency_matches: boolean | null
          check_document_number_unused: boolean | null
          content_type: string
          extracted_account_last4: string | null
          extracted_amount_cents: number | null
          extracted_bank: string | null
          extracted_confidence: number | null
          extracted_currency: string | null
          extracted_document_number: string | null
          extracted_paid_at: string | null
          file_size_bytes: number
          id: string
          lead_payment_intent_id: string
          metadata: Json
          organization_id: string
          status: string
          storage_bucket: string
          storage_path: string
          submitted_at: string
          vision_payload: Json | null
        }
        Insert: {
          check_account_is_ours?: boolean | null
          check_amount_matches?: boolean | null
          check_currency_matches?: boolean | null
          check_document_number_unused?: boolean | null
          content_type: string
          extracted_account_last4?: string | null
          extracted_amount_cents?: number | null
          extracted_bank?: string | null
          extracted_confidence?: number | null
          extracted_currency?: string | null
          extracted_document_number?: string | null
          extracted_paid_at?: string | null
          file_size_bytes: number
          id?: string
          lead_payment_intent_id: string
          metadata?: Json
          organization_id: string
          status?: string
          storage_bucket?: string
          storage_path: string
          submitted_at?: string
          vision_payload?: Json | null
        }
        Update: {
          check_account_is_ours?: boolean | null
          check_amount_matches?: boolean | null
          check_currency_matches?: boolean | null
          check_document_number_unused?: boolean | null
          content_type?: string
          extracted_account_last4?: string | null
          extracted_amount_cents?: number | null
          extracted_bank?: string | null
          extracted_confidence?: number | null
          extracted_currency?: string | null
          extracted_document_number?: string | null
          extracted_paid_at?: string | null
          file_size_bytes?: number
          id?: string
          lead_payment_intent_id?: string
          metadata?: Json
          organization_id?: string
          status?: string
          storage_bucket?: string
          storage_path?: string
          submitted_at?: string
          vision_payload?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "lead_payment_proofs_lead_payment_intent_id_fkey"
            columns: ["lead_payment_intent_id"]
            isOneToOne: false
            referencedRelation: "lead_payment_intents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_payment_proofs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_payment_webhook_events: {
        Row: {
          error_message: string | null
          event_type: string | null
          headers: Json | null
          id: string
          lead_payment_intent_id: string | null
          organization_id: string | null
          payload: Json
          processed_at: string | null
          provider: string
          received_at: string
          status: string
        }
        Insert: {
          error_message?: string | null
          event_type?: string | null
          headers?: Json | null
          id?: string
          lead_payment_intent_id?: string | null
          organization_id?: string | null
          payload: Json
          processed_at?: string | null
          provider: string
          received_at?: string
          status?: string
        }
        Update: {
          error_message?: string | null
          event_type?: string | null
          headers?: Json | null
          id?: string
          lead_payment_intent_id?: string | null
          organization_id?: string | null
          payload?: Json
          processed_at?: string | null
          provider?: string
          received_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_payment_webhook_events_lead_payment_intent_id_fkey"
            columns: ["lead_payment_intent_id"]
            isOneToOne: false
            referencedRelation: "lead_payment_intents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_payment_webhook_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_qualifying_answers: {
        Row: {
          bre_project_id: string
          captured_value: string
          conversation_id: string
          created_at: string
          id: string
          organization_id: string | null
          rule_version: string
          variable: string
        }
        Insert: {
          bre_project_id: string
          captured_value: string
          conversation_id: string
          created_at?: string
          id?: string
          organization_id?: string | null
          rule_version: string
          variable: string
        }
        Update: {
          bre_project_id?: string
          captured_value?: string
          conversation_id?: string
          created_at?: string
          id?: string
          organization_id?: string | null
          rule_version?: string
          variable?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_qualifying_answers_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_request_files: {
        Row: {
          checksum_sha256: string | null
          content_type: string
          created_at: string
          deleted_at: string | null
          field_key: string
          id: string
          original_name: string
          request_id: string
          reviewed_at: string | null
          size_bytes: number
          source: string
          status: string
          storage_path: string
        }
        Insert: {
          checksum_sha256?: string | null
          content_type: string
          created_at?: string
          deleted_at?: string | null
          field_key: string
          id?: string
          original_name: string
          request_id: string
          reviewed_at?: string | null
          size_bytes: number
          source: string
          status?: string
          storage_path: string
        }
        Update: {
          checksum_sha256?: string | null
          content_type?: string
          created_at?: string
          deleted_at?: string | null
          field_key?: string
          id?: string
          original_name?: string
          request_id?: string
          reviewed_at?: string | null
          size_bytes?: number
          source?: string
          status?: string
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_request_files_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "qualification_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_request_values: {
        Row: {
          field_key: string
          field_value: Json
          prompt_version_id: string
          received_at: string
          request_id: string
          source: string
          source_message_id: string | null
        }
        Insert: {
          field_key: string
          field_value: Json
          prompt_version_id: string
          received_at?: string
          request_id: string
          source: string
          source_message_id?: string | null
        }
        Update: {
          field_key?: string
          field_value?: Json
          prompt_version_id?: string
          received_at?: string
          request_id?: string
          source?: string
          source_message_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lead_request_values_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "qualification_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_sales_documents: {
        Row: {
          concept: string | null
          created_at: string
          currency: string | null
          customer_email: string | null
          customer_name: string | null
          customer_tax_id: string | null
          customer_tax_id_country: string | null
          document_number: string | null
          id: string
          issued_at: string | null
          lead_payment_intent_id: string | null
          line_items: Json
          metadata: Json
          organization_id: string
          pdf_storage_path: string | null
          sri_authorization_number: string | null
          subtotal_cents: number | null
          tax_cents: number | null
          total_cents: number | null
          updated_at: string
        }
        Insert: {
          concept?: string | null
          created_at?: string
          currency?: string | null
          customer_email?: string | null
          customer_name?: string | null
          customer_tax_id?: string | null
          customer_tax_id_country?: string | null
          document_number?: string | null
          id?: string
          issued_at?: string | null
          lead_payment_intent_id?: string | null
          line_items?: Json
          metadata?: Json
          organization_id: string
          pdf_storage_path?: string | null
          sri_authorization_number?: string | null
          subtotal_cents?: number | null
          tax_cents?: number | null
          total_cents?: number | null
          updated_at?: string
        }
        Update: {
          concept?: string | null
          created_at?: string
          currency?: string | null
          customer_email?: string | null
          customer_name?: string | null
          customer_tax_id?: string | null
          customer_tax_id_country?: string | null
          document_number?: string | null
          id?: string
          issued_at?: string | null
          lead_payment_intent_id?: string | null
          line_items?: Json
          metadata?: Json
          organization_id?: string
          pdf_storage_path?: string | null
          sri_authorization_number?: string | null
          subtotal_cents?: number | null
          tax_cents?: number | null
          total_cents?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_sales_documents_lead_payment_intent_id_fkey"
            columns: ["lead_payment_intent_id"]
            isOneToOne: false
            referencedRelation: "lead_payment_intents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_sales_documents_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_sql_classifications: {
        Row: {
          bre_project_id: string
          conversation_id: string
          created_at: string
          id: string
          organization_id: string | null
          pipeline_stage: string
          qualified_at: string | null
          rule_version: string
          sql_reason: string | null
          sql_status: boolean
          trigger_message_id: number | null
          trigger_template: string | null
        }
        Insert: {
          bre_project_id: string
          conversation_id: string
          created_at?: string
          id?: string
          organization_id?: string | null
          pipeline_stage: string
          qualified_at?: string | null
          rule_version: string
          sql_reason?: string | null
          sql_status: boolean
          trigger_message_id?: number | null
          trigger_template?: string | null
        }
        Update: {
          bre_project_id?: string
          conversation_id?: string
          created_at?: string
          id?: string
          organization_id?: string | null
          pipeline_stage?: string
          qualified_at?: string | null
          rule_version?: string
          sql_reason?: string | null
          sql_status?: boolean
          trigger_message_id?: number | null
          trigger_template?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lead_sql_classifications_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_team_notices: {
        Row: {
          advisor_user_id: string | null
          attempts: number
          conversation_id: string
          created_at: string
          detail: string | null
          id: string
          kind: string
          last_error: string | null
          lease_until: string | null
          next_attempt_at: string
          organization_id: string
          product_hint: string | null
          project_id: string | null
          provider_message_id: string | null
          reason: string
          sent_at: string | null
          status: string
        }
        Insert: {
          advisor_user_id?: string | null
          attempts?: number
          conversation_id: string
          created_at?: string
          detail?: string | null
          id?: string
          kind: string
          last_error?: string | null
          lease_until?: string | null
          next_attempt_at?: string
          organization_id: string
          product_hint?: string | null
          project_id?: string | null
          provider_message_id?: string | null
          reason: string
          sent_at?: string | null
          status?: string
        }
        Update: {
          advisor_user_id?: string | null
          attempts?: number
          conversation_id?: string
          created_at?: string
          detail?: string | null
          id?: string
          kind?: string
          last_error?: string | null
          lease_until?: string | null
          next_attempt_at?: string
          organization_id?: string
          product_hint?: string | null
          project_id?: string | null
          provider_message_id?: string | null
          reason?: string
          sent_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_team_notices_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      legal_acceptances: {
        Row: {
          accepted_at: string
          created_at: string
          id: string
          ip_address: string | null
          metadata: Json
          organization_id: string | null
          purpose: string
          source: string
          source_reference: string | null
          terms_document_id: string
          user_agent: string | null
          user_id: string | null
        }
        Insert: {
          accepted_at?: string
          created_at?: string
          id?: string
          ip_address?: string | null
          metadata?: Json
          organization_id?: string | null
          purpose: string
          source: string
          source_reference?: string | null
          terms_document_id: string
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          accepted_at?: string
          created_at?: string
          id?: string
          ip_address?: string | null
          metadata?: Json
          organization_id?: string | null
          purpose?: string
          source?: string
          source_reference?: string | null
          terms_document_id?: string
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "legal_acceptances_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "legal_acceptances_terms_document_id_fkey"
            columns: ["terms_document_id"]
            isOneToOne: false
            referencedRelation: "terms_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      mkt_campaign_audiences: {
        Row: {
          campaign_id: string
          contact_id: string
          id: string
          resolved_at: string
        }
        Insert: {
          campaign_id: string
          contact_id: string
          id?: string
          resolved_at?: string
        }
        Update: {
          campaign_id?: string
          contact_id?: string
          id?: string
          resolved_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mkt_campaign_audiences_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "mkt_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mkt_campaign_audiences_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "mkt_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      mkt_campaign_conversions: {
        Row: {
          campaign_id: string
          contact_id: string
          conversion_type: string
          created_at: string
          id: string
          notes: string | null
          recorded_by: string | null
        }
        Insert: {
          campaign_id: string
          contact_id: string
          conversion_type: string
          created_at?: string
          id?: string
          notes?: string | null
          recorded_by?: string | null
        }
        Update: {
          campaign_id?: string
          contact_id?: string
          conversion_type?: string
          created_at?: string
          id?: string
          notes?: string | null
          recorded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "mkt_campaign_conversions_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "mkt_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mkt_campaign_conversions_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "mkt_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      mkt_campaign_messages: {
        Row: {
          campaign_id: string
          contact_id: string
          created_at: string
          error_message: string | null
          id: string
          provider_message_id: string | null
          status: string
        }
        Insert: {
          campaign_id: string
          contact_id: string
          created_at?: string
          error_message?: string | null
          id?: string
          provider_message_id?: string | null
          status?: string
        }
        Update: {
          campaign_id?: string
          contact_id?: string
          created_at?: string
          error_message?: string | null
          id?: string
          provider_message_id?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "mkt_campaign_messages_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "mkt_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mkt_campaign_messages_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "mkt_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      mkt_campaigns: {
        Row: {
          approval_request_id: string | null
          created_at: string
          created_by: string
          id: string
          is_mass: boolean
          name: string
          scheduled_at: string | null
          segment_id: string
          sender_domain_id: string
          sent_at: string | null
          status: string
          template_id: string
          updated_at: string
        }
        Insert: {
          approval_request_id?: string | null
          created_at?: string
          created_by: string
          id?: string
          is_mass?: boolean
          name: string
          scheduled_at?: string | null
          segment_id: string
          sender_domain_id: string
          sent_at?: string | null
          status?: string
          template_id: string
          updated_at?: string
        }
        Update: {
          approval_request_id?: string | null
          created_at?: string
          created_by?: string
          id?: string
          is_mass?: boolean
          name?: string
          scheduled_at?: string | null
          segment_id?: string
          sender_domain_id?: string
          sent_at?: string | null
          status?: string
          template_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mkt_campaigns_approval_request_id_fkey"
            columns: ["approval_request_id"]
            isOneToOne: false
            referencedRelation: "approval_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mkt_campaigns_segment_id_fkey"
            columns: ["segment_id"]
            isOneToOne: false
            referencedRelation: "mkt_segments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mkt_campaigns_sender_domain_id_fkey"
            columns: ["sender_domain_id"]
            isOneToOne: false
            referencedRelation: "mkt_sender_domains"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mkt_campaigns_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "mkt_email_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      mkt_contact_consents: {
        Row: {
          consent_given: boolean
          contact_id: string
          created_at: string
          id: string
          ip: string | null
          method: string
          recorded_by: string | null
          source_detail: string | null
        }
        Insert: {
          consent_given: boolean
          contact_id: string
          created_at?: string
          id?: string
          ip?: string | null
          method: string
          recorded_by?: string | null
          source_detail?: string | null
        }
        Update: {
          consent_given?: boolean
          contact_id?: string
          created_at?: string
          id?: string
          ip?: string | null
          method?: string
          recorded_by?: string | null
          source_detail?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "mkt_contact_consents_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "mkt_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      mkt_contact_sources: {
        Row: {
          code: string
          created_at: string
          description: string | null
          id: string
          label: string
        }
        Insert: {
          code: string
          created_at?: string
          description?: string | null
          id?: string
          label: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string | null
          id?: string
          label?: string
        }
        Relationships: []
      }
      mkt_contacts: {
        Row: {
          company_name: string | null
          created_at: string
          created_by: string | null
          email: string
          first_name: string | null
          id: string
          last_name: string | null
          notes: string | null
          organization_id: string | null
          source_id: string
          status: string
          tags: string[]
          updated_at: string
        }
        Insert: {
          company_name?: string | null
          created_at?: string
          created_by?: string | null
          email: string
          first_name?: string | null
          id?: string
          last_name?: string | null
          notes?: string | null
          organization_id?: string | null
          source_id: string
          status?: string
          tags?: string[]
          updated_at?: string
        }
        Update: {
          company_name?: string | null
          created_at?: string
          created_by?: string | null
          email?: string
          first_name?: string | null
          id?: string
          last_name?: string | null
          notes?: string | null
          organization_id?: string | null
          source_id?: string
          status?: string
          tags?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mkt_contacts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mkt_contacts_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "mkt_contact_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      mkt_email_events: {
        Row: {
          campaign_message_id: string
          created_at: string
          event_type: string
          id: string
          occurred_at: string
          payload: Json
        }
        Insert: {
          campaign_message_id: string
          created_at?: string
          event_type: string
          id?: string
          occurred_at?: string
          payload?: Json
        }
        Update: {
          campaign_message_id?: string
          created_at?: string
          event_type?: string
          id?: string
          occurred_at?: string
          payload?: Json
        }
        Relationships: [
          {
            foreignKeyName: "mkt_email_events_campaign_message_id_fkey"
            columns: ["campaign_message_id"]
            isOneToOne: false
            referencedRelation: "mkt_campaign_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      mkt_email_templates: {
        Row: {
          created_at: string
          created_by: string | null
          html_body: string
          id: string
          is_active: boolean
          name: string
          subject: string
          updated_at: string
          variables: string[]
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          html_body: string
          id?: string
          is_active?: boolean
          name: string
          subject: string
          updated_at?: string
          variables?: string[]
        }
        Update: {
          created_at?: string
          created_by?: string | null
          html_body?: string
          id?: string
          is_active?: boolean
          name?: string
          subject?: string
          updated_at?: string
          variables?: string[]
        }
        Relationships: []
      }
      mkt_marketing_settings: {
        Row: {
          key: string
          updated_at: string
          value: Json
        }
        Insert: {
          key: string
          updated_at?: string
          value: Json
        }
        Update: {
          key?: string
          updated_at?: string
          value?: Json
        }
        Relationships: []
      }
      mkt_segments: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          name: string
          rules: Json
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name: string
          rules?: Json
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name?: string
          rules?: Json
          updated_at?: string
        }
        Relationships: []
      }
      mkt_sender_domains: {
        Row: {
          created_at: string
          created_by: string | null
          display_name: string
          dns_records: Json
          domain: string | null
          from_address: string
          id: string
          is_verified: boolean
          last_checked_at: string | null
          provider_status: string
          resend_domain_id: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          display_name: string
          dns_records?: Json
          domain?: string | null
          from_address: string
          id?: string
          is_verified?: boolean
          last_checked_at?: string | null
          provider_status?: string
          resend_domain_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          display_name?: string
          dns_records?: Json
          domain?: string | null
          from_address?: string
          id?: string
          is_verified?: boolean
          last_checked_at?: string | null
          provider_status?: string
          resend_domain_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      mkt_suppression_entries: {
        Row: {
          created_at: string
          created_by: string | null
          detail: string | null
          email: string
          id: string
          reason: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          detail?: string | null
          email: string
          id?: string
          reason: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          detail?: string | null
          email?: string
          id?: string
          reason?: string
        }
        Relationships: []
      }
      n8n_alert_recipients: {
        Row: {
          channel: string
          created_at: string
          created_by: string | null
          destination: string
          enabled: boolean
          id: string
          label: string | null
          updated_at: string
        }
        Insert: {
          channel: string
          created_at?: string
          created_by?: string | null
          destination: string
          enabled?: boolean
          id?: string
          label?: string | null
          updated_at?: string
        }
        Update: {
          channel?: string
          created_at?: string
          created_by?: string | null
          destination?: string
          enabled?: boolean
          id?: string
          label?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      n8n_chat_histories: {
        Row: {
          archive_changed_at: string
          bre_project_id: string | null
          channel: string | null
          contact_id: string | null
          content: string | null
          conversation_id: string | null
          created_at: string
          email: string | null
          full_name: string | null
          id: number
          message: Json | null
          metadata: Json
          organization_id: string | null
          phone: string | null
          pipeline_stage: string | null
          profile_url: string | null
          role: string | null
          session_id: string | null
        }
        Insert: {
          archive_changed_at?: string
          bre_project_id?: string | null
          channel?: string | null
          contact_id?: string | null
          content?: string | null
          conversation_id?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: never
          message?: Json | null
          metadata?: Json
          organization_id?: string | null
          phone?: string | null
          pipeline_stage?: string | null
          profile_url?: string | null
          role?: string | null
          session_id?: string | null
        }
        Update: {
          archive_changed_at?: string
          bre_project_id?: string | null
          channel?: string | null
          contact_id?: string | null
          content?: string | null
          conversation_id?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: never
          message?: Json | null
          metadata?: Json
          organization_id?: string | null
          phone?: string | null
          pipeline_stage?: string | null
          profile_url?: string | null
          role?: string | null
          session_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "n8n_chat_histories_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      n8n_error_logs: {
        Row: {
          archive_changed_at: string
          bre_project_id: string | null
          conversation_id: string | null
          created_at: string
          error_message: string
          error_payload: Json
          id: string
          node_name: string | null
          organization_id: string | null
          severity: string
          workflow_name: string | null
        }
        Insert: {
          archive_changed_at?: string
          bre_project_id?: string | null
          conversation_id?: string | null
          created_at?: string
          error_message: string
          error_payload?: Json
          id?: string
          node_name?: string | null
          organization_id?: string | null
          severity?: string
          workflow_name?: string | null
        }
        Update: {
          archive_changed_at?: string
          bre_project_id?: string | null
          conversation_id?: string | null
          created_at?: string
          error_message?: string
          error_payload?: Json
          id?: string
          node_name?: string | null
          organization_id?: string | null
          severity?: string
          workflow_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "n8n_error_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      n8n_followups_sent: {
        Row: {
          archive_changed_at: string
          bre_project_id: string
          channel: string | null
          contact_id: string | null
          conversation_id: string
          error_message: string | null
          followup_key: string
          id: string
          metadata: Json
          organization_id: string
          sent_at: string
          skip_reason: string | null
          status: string
        }
        Insert: {
          archive_changed_at?: string
          bre_project_id: string
          channel?: string | null
          contact_id?: string | null
          conversation_id: string
          error_message?: string | null
          followup_key: string
          id?: string
          metadata?: Json
          organization_id: string
          sent_at?: string
          skip_reason?: string | null
          status?: string
        }
        Update: {
          archive_changed_at?: string
          bre_project_id?: string
          channel?: string | null
          contact_id?: string | null
          conversation_id?: string
          error_message?: string | null
          followup_key?: string
          id?: string
          metadata?: Json
          organization_id?: string
          sent_at?: string
          skip_reason?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "n8n_followups_sent_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      n8n_lead_payments_sent: {
        Row: {
          lead_payment_intent_id: string
          sent_at: string
          step_key: string
        }
        Insert: {
          lead_payment_intent_id: string
          sent_at?: string
          step_key: string
        }
        Update: {
          lead_payment_intent_id?: string
          sent_at?: string
          step_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "n8n_lead_payments_sent_lead_payment_intent_id_fkey"
            columns: ["lead_payment_intent_id"]
            isOneToOne: false
            referencedRelation: "lead_payment_intents"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_action_log: {
        Row: {
          action: string
          actor_role: string | null
          actor_user_id: string | null
          correlation_id: string | null
          created_at: string
          duration_ms: number | null
          error_message: string | null
          id: string
          ip: unknown
          new_value: Json | null
          on_behalf_of_user_id: string | null
          organization_id: string
          previous_value: Json | null
          resource_id: string | null
          resource_type: string | null
          result: string
          source: string
          user_agent: string | null
        }
        Insert: {
          action: string
          actor_role?: string | null
          actor_user_id?: string | null
          correlation_id?: string | null
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          id?: string
          ip?: unknown
          new_value?: Json | null
          on_behalf_of_user_id?: string | null
          organization_id: string
          previous_value?: Json | null
          resource_id?: string | null
          resource_type?: string | null
          result?: string
          source: string
          user_agent?: string | null
        }
        Update: {
          action?: string
          actor_role?: string | null
          actor_user_id?: string | null
          correlation_id?: string | null
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          id?: string
          ip?: unknown
          new_value?: Json | null
          on_behalf_of_user_id?: string | null
          organization_id?: string
          previous_value?: Json | null
          resource_id?: string | null
          resource_type?: string | null
          result?: string
          source?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "organization_action_log_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_assigned_discounts: {
        Row: {
          assigned_at: string
          assigned_by: string | null
          discount_id: string
          note: string | null
          organization_id: string
        }
        Insert: {
          assigned_at?: string
          assigned_by?: string | null
          discount_id: string
          note?: string | null
          organization_id: string
        }
        Update: {
          assigned_at?: string
          assigned_by?: string | null
          discount_id?: string
          note?: string | null
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_assigned_discounts_discount_id_fkey"
            columns: ["discount_id"]
            isOneToOne: false
            referencedRelation: "billing_discounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_assigned_discounts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_billing_periods: {
        Row: {
          base_price_usd: number
          created_at: string
          discount_amount_usd: number
          discount_code: string | null
          dunning_policy_version: number
          extra_lead_price_usd: number
          extra_leads: number
          extra_whatsapp_message_price_usd: number
          extra_whatsapp_messages: number
          extras_amount_usd: number
          id: string
          included_qualified_leads: number
          included_whatsapp_messages: number
          list_total_usd: number | null
          organization_id: string
          paid_at: string | null
          paid_by: string | null
          payment_note: string | null
          payment_status: string
          period_end: string
          period_start: string
          plan_code: string
          plan_snapshot: Json
          qualified_leads_count: number
          reminders_sent: number[]
          total_amount_usd: number
          whatsapp_extras_amount_usd: number
          whatsapp_messages_count: number
        }
        Insert: {
          base_price_usd: number
          created_at?: string
          discount_amount_usd?: number
          discount_code?: string | null
          dunning_policy_version?: number
          extra_lead_price_usd: number
          extra_leads: number
          extra_whatsapp_message_price_usd?: number
          extra_whatsapp_messages?: number
          extras_amount_usd: number
          id?: string
          included_qualified_leads: number
          included_whatsapp_messages?: number
          list_total_usd?: number | null
          organization_id: string
          paid_at?: string | null
          paid_by?: string | null
          payment_note?: string | null
          payment_status?: string
          period_end: string
          period_start: string
          plan_code: string
          plan_snapshot: Json
          qualified_leads_count: number
          reminders_sent?: number[]
          total_amount_usd: number
          whatsapp_extras_amount_usd?: number
          whatsapp_messages_count?: number
        }
        Update: {
          base_price_usd?: number
          created_at?: string
          discount_amount_usd?: number
          discount_code?: string | null
          dunning_policy_version?: number
          extra_lead_price_usd?: number
          extra_leads?: number
          extra_whatsapp_message_price_usd?: number
          extra_whatsapp_messages?: number
          extras_amount_usd?: number
          id?: string
          included_qualified_leads?: number
          included_whatsapp_messages?: number
          list_total_usd?: number | null
          organization_id?: string
          paid_at?: string | null
          paid_by?: string | null
          payment_note?: string | null
          payment_status?: string
          period_end?: string
          period_start?: string
          plan_code?: string
          plan_snapshot?: Json
          qualified_leads_count?: number
          reminders_sent?: number[]
          total_amount_usd?: number
          whatsapp_extras_amount_usd?: number
          whatsapp_messages_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "organization_billing_periods_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_billing_profile_audit: {
        Row: {
          changed_by: string | null
          created_at: string
          id: string
          new_values: Json
          organization_id: string
          previous_values: Json
        }
        Insert: {
          changed_by?: string | null
          created_at?: string
          id?: string
          new_values: Json
          organization_id: string
          previous_values: Json
        }
        Update: {
          changed_by?: string | null
          created_at?: string
          id?: string
          new_values?: Json
          organization_id?: string
          previous_values?: Json
        }
        Relationships: [
          {
            foreignKeyName: "organization_billing_profile_audit_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_billing_profiles: {
        Row: {
          billing_email: string | null
          created_at: string
          direccion: string | null
          organization_id: string
          razon_social: string
          tax_id: string
          tax_id_country: string
          telefono: string | null
          updated_at: string
        }
        Insert: {
          billing_email?: string | null
          created_at?: string
          direccion?: string | null
          organization_id: string
          razon_social: string
          tax_id: string
          tax_id_country?: string
          telefono?: string | null
          updated_at?: string
        }
        Update: {
          billing_email?: string | null
          created_at?: string
          direccion?: string | null
          organization_id?: string
          razon_social?: string
          tax_id?: string
          tax_id_country?: string
          telefono?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_billing_profiles_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_campaign_settings: {
        Row: {
          created_at: string
          eligible_stages: string[]
          enabled: boolean
          enabled_at: string | null
          grace_minutes: number
          handoff_delay_minutes: number
          handoff_enabled: boolean
          organization_id: string
          quiet_recent_minutes: number
          step_1_delay_minutes: number
          step_1_message: string | null
          step_2_delay_minutes: number
          step_2_message: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          eligible_stages?: string[]
          enabled?: boolean
          enabled_at?: string | null
          grace_minutes?: number
          handoff_delay_minutes?: number
          handoff_enabled?: boolean
          organization_id: string
          quiet_recent_minutes?: number
          step_1_delay_minutes?: number
          step_1_message?: string | null
          step_2_delay_minutes?: number
          step_2_message?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          eligible_stages?: string[]
          enabled?: boolean
          enabled_at?: string | null
          grace_minutes?: number
          handoff_delay_minutes?: number
          handoff_enabled?: boolean
          organization_id?: string
          quiet_recent_minutes?: number
          step_1_delay_minutes?: number
          step_1_message?: string | null
          step_2_delay_minutes?: number
          step_2_message?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "organization_campaign_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_channel_bot_settings: {
        Row: {
          bot_enabled: boolean
          bot_off_notice_enabled: boolean
          chatwoot_account_id: number
          chatwoot_inbox_id: number
          off_hours_notice_enabled: boolean
          organization_id: string
          updated_at: string
          updated_by: string | null
          website_whatsapp_invite_enabled: boolean
          website_whatsapp_invite_message: string | null
          website_whatsapp_invite_url: string | null
        }
        Insert: {
          bot_enabled?: boolean
          bot_off_notice_enabled?: boolean
          chatwoot_account_id: number
          chatwoot_inbox_id: number
          off_hours_notice_enabled?: boolean
          organization_id: string
          updated_at?: string
          updated_by?: string | null
          website_whatsapp_invite_enabled?: boolean
          website_whatsapp_invite_message?: string | null
          website_whatsapp_invite_url?: string | null
        }
        Update: {
          bot_enabled?: boolean
          bot_off_notice_enabled?: boolean
          chatwoot_account_id?: number
          chatwoot_inbox_id?: number
          off_hours_notice_enabled?: boolean
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
          website_whatsapp_invite_enabled?: boolean
          website_whatsapp_invite_message?: string | null
          website_whatsapp_invite_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "organization_channel_bot_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_channels: {
        Row: {
          channel_type: string
          chatwoot_account_id: number
          chatwoot_inbox_id: number
          created_at: string
          created_by: string | null
          id: string
          organization_id: string
        }
        Insert: {
          channel_type: string
          chatwoot_account_id: number
          chatwoot_inbox_id: number
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id: string
        }
        Update: {
          channel_type?: string
          chatwoot_account_id?: number
          chatwoot_inbox_id?: number
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_channels_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_chatwoot_accounts: {
        Row: {
          bot_delivery_mode: string
          chatwoot_account_id: number
          chatwoot_admin_email: string | null
          chatwoot_base_url: string | null
          created_at: string
          integration_id: string
          meta_oauth_app_ready: boolean
          organization_id: string
          tiktok_oauth_app_ready: boolean
          updated_at: string
          webhook_route_token: string
          webhook_routed_at: string | null
        }
        Insert: {
          bot_delivery_mode?: string
          chatwoot_account_id: number
          chatwoot_admin_email?: string | null
          chatwoot_base_url?: string | null
          created_at?: string
          integration_id?: string
          meta_oauth_app_ready?: boolean
          organization_id: string
          tiktok_oauth_app_ready?: boolean
          updated_at?: string
          webhook_route_token?: string
          webhook_routed_at?: string | null
        }
        Update: {
          bot_delivery_mode?: string
          chatwoot_account_id?: number
          chatwoot_admin_email?: string | null
          chatwoot_base_url?: string | null
          created_at?: string
          integration_id?: string
          meta_oauth_app_ready?: boolean
          organization_id?: string
          tiktok_oauth_app_ready?: boolean
          updated_at?: string
          webhook_route_token?: string
          webhook_routed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "organization_chatwoot_accounts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_email_sending_state: {
        Row: {
          block_reason: string | null
          blocked_until: string | null
          first_campaign_send_at: string | null
          last_error: string | null
          last_error_at: string | null
          organization_id: string
          updated_at: string
        }
        Insert: {
          block_reason?: string | null
          blocked_until?: string | null
          first_campaign_send_at?: string | null
          last_error?: string | null
          last_error_at?: string | null
          organization_id: string
          updated_at?: string
        }
        Update: {
          block_reason?: string | null
          blocked_until?: string | null
          first_campaign_send_at?: string | null
          last_error?: string | null
          last_error_at?: string | null
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_email_sending_state_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_integration_providers: {
        Row: {
          calendar_provider: string
          created_at: string
          email_provider: string
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          calendar_provider?: string
          created_at?: string
          email_provider?: string
          organization_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          calendar_provider?: string
          created_at?: string
          email_provider?: string
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "organization_integration_providers_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_integration_secrets: {
        Row: {
          created_at: string
          organization_id: string
          secret_key: string
          updated_at: string
          vault_secret_id: string
        }
        Insert: {
          created_at?: string
          organization_id: string
          secret_key: string
          updated_at?: string
          vault_secret_id: string
        }
        Update: {
          created_at?: string
          organization_id?: string
          secret_key?: string
          updated_at?: string
          vault_secret_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_integration_secrets_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_invitations: {
        Row: {
          accepted_at: string | null
          created_at: string
          email: string
          expires_at: string | null
          group_id: string | null
          id: string
          invited_by: string | null
          invited_user_id: string | null
          metadata: Json
          organization_id: string
          role: Database["public"]["Enums"]["app_role"]
          status: string
          token_hash: string | null
          updated_at: string
        }
        Insert: {
          accepted_at?: string | null
          created_at?: string
          email: string
          expires_at?: string | null
          group_id?: string | null
          id?: string
          invited_by?: string | null
          invited_user_id?: string | null
          metadata?: Json
          organization_id: string
          role?: Database["public"]["Enums"]["app_role"]
          status?: string
          token_hash?: string | null
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          email?: string
          expires_at?: string | null
          group_id?: string | null
          id?: string
          invited_by?: string | null
          invited_user_id?: string | null
          metadata?: Json
          organization_id?: string
          role?: Database["public"]["Enums"]["app_role"]
          status?: string
          token_hash?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_invitations_group_fkey"
            columns: ["group_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "organization_member_groups"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "organization_invitations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_member_email_changes: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          new_email: string
          old_email: string
          organization_id: string
          requested_by: string | null
          resolved_at: string | null
          status: string
          token_hash: string
          user_id: string
        }
        Insert: {
          created_at?: string
          expires_at: string
          id?: string
          new_email: string
          old_email: string
          organization_id: string
          requested_by?: string | null
          resolved_at?: string | null
          status?: string
          token_hash: string
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          new_email?: string
          old_email?: string
          organization_id?: string
          requested_by?: string | null
          resolved_at?: string | null
          status?: string
          token_hash?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_member_email_changes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_member_groups: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string
          organization_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_member_groups_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_member_lead_settings: {
        Row: {
          availability_changed_at: string | null
          availability_changed_by: string | null
          available: boolean
          created_at: string
          friday_enabled: boolean
          friday_end: string | null
          friday_start: string | null
          has_schedule: boolean
          monday_enabled: boolean
          monday_end: string | null
          monday_start: string | null
          organization_id: string
          saturday_enabled: boolean
          saturday_end: string | null
          saturday_start: string | null
          sunday_enabled: boolean
          sunday_end: string | null
          sunday_start: string | null
          thursday_enabled: boolean
          thursday_end: string | null
          thursday_start: string | null
          tuesday_enabled: boolean
          tuesday_end: string | null
          tuesday_start: string | null
          updated_at: string
          updated_by: string | null
          user_id: string
          wednesday_enabled: boolean
          wednesday_end: string | null
          wednesday_start: string | null
          weight: number
        }
        Insert: {
          availability_changed_at?: string | null
          availability_changed_by?: string | null
          available?: boolean
          created_at?: string
          friday_enabled?: boolean
          friday_end?: string | null
          friday_start?: string | null
          has_schedule?: boolean
          monday_enabled?: boolean
          monday_end?: string | null
          monday_start?: string | null
          organization_id: string
          saturday_enabled?: boolean
          saturday_end?: string | null
          saturday_start?: string | null
          sunday_enabled?: boolean
          sunday_end?: string | null
          sunday_start?: string | null
          thursday_enabled?: boolean
          thursday_end?: string | null
          thursday_start?: string | null
          tuesday_enabled?: boolean
          tuesday_end?: string | null
          tuesday_start?: string | null
          updated_at?: string
          updated_by?: string | null
          user_id: string
          wednesday_enabled?: boolean
          wednesday_end?: string | null
          wednesday_start?: string | null
          weight?: number
        }
        Update: {
          availability_changed_at?: string | null
          availability_changed_by?: string | null
          available?: boolean
          created_at?: string
          friday_enabled?: boolean
          friday_end?: string | null
          friday_start?: string | null
          has_schedule?: boolean
          monday_enabled?: boolean
          monday_end?: string | null
          monday_start?: string | null
          organization_id?: string
          saturday_enabled?: boolean
          saturday_end?: string | null
          saturday_start?: string | null
          sunday_enabled?: boolean
          sunday_end?: string | null
          sunday_start?: string | null
          thursday_enabled?: boolean
          thursday_end?: string | null
          thursday_start?: string | null
          tuesday_enabled?: boolean
          tuesday_end?: string | null
          tuesday_start?: string | null
          updated_at?: string
          updated_by?: string | null
          user_id?: string
          wednesday_enabled?: boolean
          wednesday_end?: string | null
          wednesday_start?: string | null
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "organization_member_lead_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_member_products: {
        Row: {
          created_at: string
          created_by: string | null
          organization_id: string
          product_value: string
          user_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          organization_id: string
          product_value: string
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          organization_id?: string
          product_value?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_member_products_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_members: {
        Row: {
          created_at: string
          group_id: string | null
          invited_by: string | null
          organization_id: string
          role: Database["public"]["Enums"]["app_role"]
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          group_id?: string | null
          invited_by?: string | null
          organization_id: string
          role?: Database["public"]["Enums"]["app_role"]
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          group_id?: string | null
          invited_by?: string | null
          organization_id?: string
          role?: Database["public"]["Enums"]["app_role"]
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_members_group_fkey"
            columns: ["group_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "organization_member_groups"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "organization_members_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_notification_settings: {
        Row: {
          attend_reminder_enabled: boolean
          attend_reminder_enabled_at: string | null
          attend_reminder_hours: number
          attend_reminder_origins: string[]
          bot_events_email: string | null
          cancellation_email: string | null
          copy_business_on_handoff: boolean
          created_at: string
          doubts_email: string | null
          error_email: string | null
          notify_advisor_on_assignment: boolean
          notify_appointments: boolean
          notify_doubts: boolean
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          attend_reminder_enabled?: boolean
          attend_reminder_enabled_at?: string | null
          attend_reminder_hours?: number
          attend_reminder_origins?: string[]
          bot_events_email?: string | null
          cancellation_email?: string | null
          copy_business_on_handoff?: boolean
          created_at?: string
          doubts_email?: string | null
          error_email?: string | null
          notify_advisor_on_assignment?: boolean
          notify_appointments?: boolean
          notify_doubts?: boolean
          organization_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          attend_reminder_enabled?: boolean
          attend_reminder_enabled_at?: string | null
          attend_reminder_hours?: number
          attend_reminder_origins?: string[]
          bot_events_email?: string | null
          cancellation_email?: string | null
          copy_business_on_handoff?: boolean
          created_at?: string
          doubts_email?: string | null
          error_email?: string | null
          notify_advisor_on_assignment?: boolean
          notify_appointments?: boolean
          notify_doubts?: boolean
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "organization_notification_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_onboarding_channels: {
        Row: {
          created_at: string
          organization_id: string
          telegram_inbox_id: number | null
          telegram_name: string | null
          telegram_requested: boolean
          updated_at: string
          website_inbox_id: number | null
          website_name: string | null
          website_requested: boolean
          website_url: string | null
          website_welcome_tagline: string | null
          website_welcome_title: string | null
          website_widget_color: string | null
        }
        Insert: {
          created_at?: string
          organization_id: string
          telegram_inbox_id?: number | null
          telegram_name?: string | null
          telegram_requested?: boolean
          updated_at?: string
          website_inbox_id?: number | null
          website_name?: string | null
          website_requested?: boolean
          website_url?: string | null
          website_welcome_tagline?: string | null
          website_welcome_title?: string | null
          website_widget_color?: string | null
        }
        Update: {
          created_at?: string
          organization_id?: string
          telegram_inbox_id?: number | null
          telegram_name?: string | null
          telegram_requested?: boolean
          updated_at?: string
          website_inbox_id?: number | null
          website_name?: string | null
          website_requested?: boolean
          website_url?: string | null
          website_welcome_tagline?: string | null
          website_welcome_title?: string | null
          website_widget_color?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "organization_onboarding_channels_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_one_time_charges: {
        Row: {
          created_at: string
          created_by: string | null
          currency: string
          due_at: string
          dunning_paused_until: string | null
          id: string
          installment_number: number
          issued_at: string
          kind: string
          metadata: Json
          note: string | null
          organization_id: string
          paid_at: string | null
          source_checkout_intent_id: string | null
          status: string
          subtotal_usd: number
          tax_usd: number
          total_usd: number
          updated_at: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          currency?: string
          due_at: string
          dunning_paused_until?: string | null
          id?: string
          installment_number: number
          issued_at?: string
          kind?: string
          metadata?: Json
          note?: string | null
          organization_id: string
          paid_at?: string | null
          source_checkout_intent_id?: string | null
          status?: string
          subtotal_usd: number
          tax_usd?: number
          total_usd: number
          updated_at?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          currency?: string
          due_at?: string
          dunning_paused_until?: string | null
          id?: string
          installment_number?: number
          issued_at?: string
          kind?: string
          metadata?: Json
          note?: string | null
          organization_id?: string
          paid_at?: string | null
          source_checkout_intent_id?: string | null
          status?: string
          subtotal_usd?: number
          tax_usd?: number
          total_usd?: number
          updated_at?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "organization_one_time_charges_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_one_time_charges_source_checkout_intent_id_fkey"
            columns: ["source_checkout_intent_id"]
            isOneToOne: false
            referencedRelation: "checkout_intents"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_openai_bot_key_state: {
        Row: {
          key_source: string
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          key_source: string
          organization_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          key_source?: string
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "organization_openai_bot_key_state_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_payment_settings: {
        Row: {
          amount_mode: string
          auto_approve_enabled: boolean
          bank_accounts: Json
          created_at: string
          default_currency: string
          enabled: boolean
          enabled_at: string | null
          enabled_methods: string[]
          fixed_amount_cents: number | null
          organization_id: string
          payment_window_hours: number
          percentage_bps: number | null
          refund_policy_text: string | null
          reminder_offsets_min: number[]
          review_sla_hours: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          amount_mode?: string
          auto_approve_enabled?: boolean
          bank_accounts?: Json
          created_at?: string
          default_currency?: string
          enabled?: boolean
          enabled_at?: string | null
          enabled_methods?: string[]
          fixed_amount_cents?: number | null
          organization_id: string
          payment_window_hours?: number
          percentage_bps?: number | null
          refund_policy_text?: string | null
          reminder_offsets_min?: number[]
          review_sla_hours?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          amount_mode?: string
          auto_approve_enabled?: boolean
          bank_accounts?: Json
          created_at?: string
          default_currency?: string
          enabled?: boolean
          enabled_at?: string | null
          enabled_methods?: string[]
          fixed_amount_cents?: number | null
          organization_id?: string
          payment_window_hours?: number
          percentage_bps?: number | null
          refund_policy_text?: string | null
          reminder_offsets_min?: number[]
          review_sla_hours?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "organization_payment_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_pending_meta_configs: {
        Row: {
          access_token: string
          ad_account_id: string
          created_at: string
          dataset_id: string
          event_source_url: string
          organization_id: string
          system_name: string
          updated_at: string
          whatsapp_business_account_id: string
        }
        Insert: {
          access_token?: string
          ad_account_id?: string
          created_at?: string
          dataset_id?: string
          event_source_url?: string
          organization_id: string
          system_name?: string
          updated_at?: string
          whatsapp_business_account_id?: string
        }
        Update: {
          access_token?: string
          ad_account_id?: string
          created_at?: string
          dataset_id?: string
          event_source_url?: string
          organization_id?: string
          system_name?: string
          updated_at?: string
          whatsapp_business_account_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_pending_meta_configs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_subscriptions: {
        Row: {
          billing_cycle: string
          created_at: string
          current_period_start: string
          discount_snapshot: Json
          id: string
          initial_payment_approved_at: string | null
          metadata: Json
          next_renewal_at: string
          organization_id: string
          plan_id: string
          source_checkout_intent_id: string | null
          status: string
          status_changed_at: string
          subscribed_at: string
          updated_at: string
        }
        Insert: {
          billing_cycle?: string
          created_at?: string
          current_period_start?: string
          discount_snapshot?: Json
          id?: string
          initial_payment_approved_at?: string | null
          metadata?: Json
          next_renewal_at: string
          organization_id: string
          plan_id: string
          source_checkout_intent_id?: string | null
          status?: string
          status_changed_at?: string
          subscribed_at?: string
          updated_at?: string
        }
        Update: {
          billing_cycle?: string
          created_at?: string
          current_period_start?: string
          discount_snapshot?: Json
          id?: string
          initial_payment_approved_at?: string | null
          metadata?: Json
          next_renewal_at?: string
          organization_id?: string
          plan_id?: string
          source_checkout_intent_id?: string | null
          status?: string
          status_changed_at?: string
          subscribed_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_subscriptions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "subscription_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_subscriptions_source_checkout_intent_id_fkey"
            columns: ["source_checkout_intent_id"]
            isOneToOne: false
            referencedRelation: "checkout_intents"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_trials: {
        Row: {
          activation_requested_at: string | null
          cleanup_started_at: string | null
          converted_at: string | null
          created_at: string
          email_fingerprint: string
          extended_at: string | null
          extended_by: string | null
          metadata: Json
          onboarding_due_at: string | null
          onboarding_started_at: string | null
          organization_id: string
          payment_grace_ends_at: string | null
          registration_request_id: string | null
          status: string
          trial_ends_at: string | null
          trial_started_at: string | null
          updated_at: string
        }
        Insert: {
          activation_requested_at?: string | null
          cleanup_started_at?: string | null
          converted_at?: string | null
          created_at?: string
          email_fingerprint: string
          extended_at?: string | null
          extended_by?: string | null
          metadata?: Json
          onboarding_due_at?: string | null
          onboarding_started_at?: string | null
          organization_id: string
          payment_grace_ends_at?: string | null
          registration_request_id?: string | null
          status?: string
          trial_ends_at?: string | null
          trial_started_at?: string | null
          updated_at?: string
        }
        Update: {
          activation_requested_at?: string | null
          cleanup_started_at?: string | null
          converted_at?: string | null
          created_at?: string
          email_fingerprint?: string
          extended_at?: string | null
          extended_by?: string | null
          metadata?: Json
          onboarding_due_at?: string | null
          onboarding_started_at?: string | null
          organization_id?: string
          payment_grace_ends_at?: string | null
          registration_request_id?: string | null
          status?: string
          trial_ends_at?: string | null
          trial_started_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_trials_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_trials_registration_request_id_fkey"
            columns: ["registration_request_id"]
            isOneToOne: true
            referencedRelation: "trial_registration_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_whatsapp_cloud_accounts: {
        Row: {
          chatwoot_inbox_id: number | null
          created_at: string
          display_phone_number: string | null
          last_checked_at: string | null
          last_error: string | null
          organization_id: string
          phone_number_id: string
          status: string
          updated_at: string
          updated_by: string | null
          verified_name: string | null
          waba_id: string
        }
        Insert: {
          chatwoot_inbox_id?: number | null
          created_at?: string
          display_phone_number?: string | null
          last_checked_at?: string | null
          last_error?: string | null
          organization_id: string
          phone_number_id: string
          status?: string
          updated_at?: string
          updated_by?: string | null
          verified_name?: string | null
          waba_id: string
        }
        Update: {
          chatwoot_inbox_id?: number | null
          created_at?: string
          display_phone_number?: string | null
          last_checked_at?: string | null
          last_error?: string | null
          organization_id?: string
          phone_number_id?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
          verified_name?: string | null
          waba_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_whatsapp_cloud_accounts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          metadata: Json
          name: string
          slug: string | null
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          metadata?: Json
          name: string
          slug?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          metadata?: Json
          name?: string
          slug?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      partner_contact_decisions: {
        Row: {
          created_at: string
          decided_at: string
          decided_by: string
          decision: Database["public"]["Enums"]["partner_contact_decision"]
          decision_note: string | null
          id: string
          partner_signup_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          decided_at?: string
          decided_by: string
          decision: Database["public"]["Enums"]["partner_contact_decision"]
          decision_note?: string | null
          id?: string
          partner_signup_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          decided_at?: string
          decided_by?: string
          decision?: Database["public"]["Enums"]["partner_contact_decision"]
          decision_note?: string | null
          id?: string
          partner_signup_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      partner_referrals: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          id: string
          linked_by: string
          linked_note: string | null
          organization_id: string | null
          organization_name: string | null
          partner_active_clients: string | null
          partner_city: string | null
          partner_company: string
          partner_contact_name: string
          partner_email: string
          partner_fit: string | null
          partner_payout_account_number: string | null
          partner_payout_bank: string | null
          partner_payout_payment_link: string | null
          partner_potential_client: string | null
          partner_signup_created_at: string | null
          partner_signup_id: string
          partner_source_page: string | null
          partner_type: string | null
          partner_web_profile: string | null
          partner_whatsapp: string | null
          reward_amount_usd: number | null
          reward_proof_path: string | null
          reward_status: Database["public"]["Enums"]["partner_reward_status"]
          third_period_billing_period_id: string | null
          third_period_flagged_at: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          linked_by: string
          linked_note?: string | null
          organization_id?: string | null
          organization_name?: string | null
          partner_active_clients?: string | null
          partner_city?: string | null
          partner_company: string
          partner_contact_name: string
          partner_email: string
          partner_fit?: string | null
          partner_payout_account_number?: string | null
          partner_payout_bank?: string | null
          partner_payout_payment_link?: string | null
          partner_potential_client?: string | null
          partner_signup_created_at?: string | null
          partner_signup_id: string
          partner_source_page?: string | null
          partner_type?: string | null
          partner_web_profile?: string | null
          partner_whatsapp?: string | null
          reward_amount_usd?: number | null
          reward_proof_path?: string | null
          reward_status?: Database["public"]["Enums"]["partner_reward_status"]
          third_period_billing_period_id?: string | null
          third_period_flagged_at?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          linked_by?: string
          linked_note?: string | null
          organization_id?: string | null
          organization_name?: string | null
          partner_active_clients?: string | null
          partner_city?: string | null
          partner_company?: string
          partner_contact_name?: string
          partner_email?: string
          partner_fit?: string | null
          partner_payout_account_number?: string | null
          partner_payout_bank?: string | null
          partner_payout_payment_link?: string | null
          partner_potential_client?: string | null
          partner_signup_created_at?: string | null
          partner_signup_id?: string
          partner_source_page?: string | null
          partner_type?: string | null
          partner_web_profile?: string | null
          partner_whatsapp?: string | null
          reward_amount_usd?: number | null
          reward_proof_path?: string | null
          reward_status?: Database["public"]["Enums"]["partner_reward_status"]
          third_period_billing_period_id?: string | null
          third_period_flagged_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_referrals_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_referrals_third_period_billing_period_id_fkey"
            columns: ["third_period_billing_period_id"]
            isOneToOne: false
            referencedRelation: "organization_billing_periods"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_bank_accounts: {
        Row: {
          account_number: string
          account_type: string
          bank_name: string
          country_code: string
          created_at: string
          currency: string
          email: string | null
          holder_name: string
          holder_tax_id: string | null
          id: string
          instructions: string | null
          is_active: boolean
          metadata: Json
          phone: string | null
          region_code: string | null
          region_label: string | null
          sort_order: number
          updated_at: string
        }
        Insert: {
          account_number: string
          account_type: string
          bank_name: string
          country_code?: string
          created_at?: string
          currency?: string
          email?: string | null
          holder_name: string
          holder_tax_id?: string | null
          id?: string
          instructions?: string | null
          is_active?: boolean
          metadata?: Json
          phone?: string | null
          region_code?: string | null
          region_label?: string | null
          sort_order?: number
          updated_at?: string
        }
        Update: {
          account_number?: string
          account_type?: string
          bank_name?: string
          country_code?: string
          created_at?: string
          currency?: string
          email?: string | null
          holder_name?: string
          holder_tax_id?: string | null
          id?: string
          instructions?: string | null
          is_active?: boolean
          metadata?: Json
          phone?: string | null
          region_code?: string | null
          region_label?: string | null
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      payment_intents: {
        Row: {
          amount_subtotal_usd: number
          approved_at: string | null
          billing_period_id: string | null
          checkout_intent_id: string | null
          created_at: string
          currency: string
          due_at: string | null
          external_transaction_id: string | null
          id: string
          metadata: Json
          one_time_charge_id: string | null
          organization_id: string | null
          provider: string
          provider_reference: string
          rejected_at: string | null
          status: string
          tax_usd: number
          total_amount_usd: number
          updated_at: string
        }
        Insert: {
          amount_subtotal_usd?: number
          approved_at?: string | null
          billing_period_id?: string | null
          checkout_intent_id?: string | null
          created_at?: string
          currency?: string
          due_at?: string | null
          external_transaction_id?: string | null
          id?: string
          metadata?: Json
          one_time_charge_id?: string | null
          organization_id?: string | null
          provider?: string
          provider_reference: string
          rejected_at?: string | null
          status?: string
          tax_usd?: number
          total_amount_usd?: number
          updated_at?: string
        }
        Update: {
          amount_subtotal_usd?: number
          approved_at?: string | null
          billing_period_id?: string | null
          checkout_intent_id?: string | null
          created_at?: string
          currency?: string
          due_at?: string | null
          external_transaction_id?: string | null
          id?: string
          metadata?: Json
          one_time_charge_id?: string | null
          organization_id?: string | null
          provider?: string
          provider_reference?: string
          rejected_at?: string | null
          status?: string
          tax_usd?: number
          total_amount_usd?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_intents_billing_period_id_fkey"
            columns: ["billing_period_id"]
            isOneToOne: false
            referencedRelation: "organization_billing_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_intents_checkout_intent_id_fkey"
            columns: ["checkout_intent_id"]
            isOneToOne: false
            referencedRelation: "checkout_intents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_intents_one_time_charge_id_fkey"
            columns: ["one_time_charge_id"]
            isOneToOne: false
            referencedRelation: "organization_one_time_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_intents_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_proofs: {
        Row: {
          amount_declared_usd: number | null
          checkout_intent_id: string | null
          comment: string | null
          content_type: string
          file_size_bytes: number
          id: string
          metadata: Json
          organization_id: string | null
          original_file_name: string
          payment_intent_id: string
          source_bank: string | null
          status: string
          storage_bucket: string
          storage_path: string
          transfer_date: string | null
          transfer_reference: string | null
          uploaded_at: string
          uploaded_by_user_id: string | null
        }
        Insert: {
          amount_declared_usd?: number | null
          checkout_intent_id?: string | null
          comment?: string | null
          content_type: string
          file_size_bytes: number
          id?: string
          metadata?: Json
          organization_id?: string | null
          original_file_name: string
          payment_intent_id: string
          source_bank?: string | null
          status?: string
          storage_bucket?: string
          storage_path: string
          transfer_date?: string | null
          transfer_reference?: string | null
          uploaded_at?: string
          uploaded_by_user_id?: string | null
        }
        Update: {
          amount_declared_usd?: number | null
          checkout_intent_id?: string | null
          comment?: string | null
          content_type?: string
          file_size_bytes?: number
          id?: string
          metadata?: Json
          organization_id?: string | null
          original_file_name?: string
          payment_intent_id?: string
          source_bank?: string | null
          status?: string
          storage_bucket?: string
          storage_path?: string
          transfer_date?: string | null
          transfer_reference?: string | null
          uploaded_at?: string
          uploaded_by_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payment_proofs_checkout_intent_id_fkey"
            columns: ["checkout_intent_id"]
            isOneToOne: false
            referencedRelation: "checkout_intents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_proofs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_proofs_payment_intent_id_fkey"
            columns: ["payment_intent_id"]
            isOneToOne: false
            referencedRelation: "payment_intents"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_reviews: {
        Row: {
          checkout_intent_id: string | null
          id: string
          internal_comment: string | null
          metadata: Json
          payment_intent_id: string
          review_status: string
          reviewed_at: string
          reviewed_by: string | null
          visible_comment: string | null
        }
        Insert: {
          checkout_intent_id?: string | null
          id?: string
          internal_comment?: string | null
          metadata?: Json
          payment_intent_id: string
          review_status: string
          reviewed_at?: string
          reviewed_by?: string | null
          visible_comment?: string | null
        }
        Update: {
          checkout_intent_id?: string | null
          id?: string
          internal_comment?: string | null
          metadata?: Json
          payment_intent_id?: string
          review_status?: string
          reviewed_at?: string
          reviewed_by?: string | null
          visible_comment?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payment_reviews_checkout_intent_id_fkey"
            columns: ["checkout_intent_id"]
            isOneToOne: false
            referencedRelation: "checkout_intents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_reviews_payment_intent_id_fkey"
            columns: ["payment_intent_id"]
            isOneToOne: false
            referencedRelation: "payment_intents"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_admin_bootstrap_tokens: {
        Row: {
          created_at: string
          created_by: string | null
          expires_at: string
          token: string
          used_at: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          expires_at?: string
          token?: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expires_at?: string
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      provider_status_components: {
        Row: {
          availability: number | null
          created_at: string
          current_status: string
          external_id: string
          first_seen_at: string
          id: string
          last_seen_at: string
          position: number
          public_name: string
          section_external_id: string | null
          section_name: string | null
          section_position: number
          source_id: string
          source_payload: Json
          updated_at: string
        }
        Insert: {
          availability?: number | null
          created_at?: string
          current_status?: string
          external_id: string
          first_seen_at?: string
          id?: string
          last_seen_at?: string
          position?: number
          public_name: string
          section_external_id?: string | null
          section_name?: string | null
          section_position?: number
          source_id: string
          source_payload?: Json
          updated_at?: string
        }
        Update: {
          availability?: number | null
          created_at?: string
          current_status?: string
          external_id?: string
          first_seen_at?: string
          id?: string
          last_seen_at?: string
          position?: number
          public_name?: string
          section_external_id?: string | null
          section_name?: string | null
          section_position?: number
          source_id?: string
          source_payload?: Json
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_status_components_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "provider_status_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      provider_status_incidents: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          affected_components: Json
          assigned_to: string | null
          created_at: string
          ends_at: string | null
          external_id: string
          first_seen_at: string
          id: string
          internal_note: string | null
          last_seen_at: string
          report_type: string | null
          resolved_at: string | null
          source_id: string
          source_payload: Json
          source_url: string | null
          starts_at: string | null
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          affected_components?: Json
          assigned_to?: string | null
          created_at?: string
          ends_at?: string | null
          external_id: string
          first_seen_at?: string
          id?: string
          internal_note?: string | null
          last_seen_at?: string
          report_type?: string | null
          resolved_at?: string | null
          source_id: string
          source_payload?: Json
          source_url?: string | null
          starts_at?: string | null
          status: string
          title: string
          updated_at?: string
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          affected_components?: Json
          assigned_to?: string | null
          created_at?: string
          ends_at?: string | null
          external_id?: string
          first_seen_at?: string
          id?: string
          internal_note?: string | null
          last_seen_at?: string
          report_type?: string | null
          resolved_at?: string | null
          source_id?: string
          source_payload?: Json
          source_url?: string | null
          starts_at?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_status_incidents_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "provider_status_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      provider_status_notification_deliveries: {
        Row: {
          attempts: number
          created_at: string
          event_key: string
          event_type: string
          id: string
          incident_id: string | null
          last_error: string | null
          payload: Json
          recipients: string[]
          resend_email_id: string | null
          sent_at: string | null
          source_id: string | null
          status: string
          update_id: string | null
          updated_at: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          event_key: string
          event_type: string
          id?: string
          incident_id?: string | null
          last_error?: string | null
          payload?: Json
          recipients?: string[]
          resend_email_id?: string | null
          sent_at?: string | null
          source_id?: string | null
          status?: string
          update_id?: string | null
          updated_at?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          event_key?: string
          event_type?: string
          id?: string
          incident_id?: string | null
          last_error?: string | null
          payload?: Json
          recipients?: string[]
          resend_email_id?: string | null
          sent_at?: string | null
          source_id?: string | null
          status?: string
          update_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_status_notification_deliveries_incident_id_fkey"
            columns: ["incident_id"]
            isOneToOne: false
            referencedRelation: "provider_status_incidents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_status_notification_deliveries_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "provider_status_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_status_notification_deliveries_update_id_fkey"
            columns: ["update_id"]
            isOneToOne: false
            referencedRelation: "provider_status_updates"
            referencedColumns: ["id"]
          },
        ]
      }
      provider_status_notification_recipients: {
        Row: {
          created_at: string
          created_by: string | null
          email: string
          id: string
          is_active: boolean
          source_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          email: string
          id?: string
          is_active?: boolean
          source_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          email?: string
          id?: string
          is_active?: boolean
          source_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_status_notification_recipients_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "provider_status_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      provider_status_sources: {
        Row: {
          aggregate_status: string
          consecutive_failures: number
          created_at: string
          display_name: string
          email_notifications_enabled: boolean
          failure_alert_open: boolean
          id: string
          initialized_at: string | null
          is_enabled: boolean
          json_url: string
          last_checked_at: string | null
          last_error: string | null
          last_failure_at: string | null
          last_success_at: string | null
          provider_key: string
          source_updated_at: string | null
          status_page_url: string
          updated_at: string
        }
        Insert: {
          aggregate_status?: string
          consecutive_failures?: number
          created_at?: string
          display_name: string
          email_notifications_enabled?: boolean
          failure_alert_open?: boolean
          id?: string
          initialized_at?: string | null
          is_enabled?: boolean
          json_url: string
          last_checked_at?: string | null
          last_error?: string | null
          last_failure_at?: string | null
          last_success_at?: string | null
          provider_key: string
          source_updated_at?: string | null
          status_page_url: string
          updated_at?: string
        }
        Update: {
          aggregate_status?: string
          consecutive_failures?: number
          created_at?: string
          display_name?: string
          email_notifications_enabled?: boolean
          failure_alert_open?: boolean
          id?: string
          initialized_at?: string | null
          is_enabled?: boolean
          json_url?: string
          last_checked_at?: string | null
          last_error?: string | null
          last_failure_at?: string | null
          last_success_at?: string | null
          provider_key?: string
          source_updated_at?: string | null
          status_page_url?: string
          updated_at?: string
        }
        Relationships: []
      }
      provider_status_sync_runs: {
        Row: {
          counters: Json
          created_at: string
          error_message: string | null
          finished_at: string | null
          http_status: number | null
          id: string
          source_id: string | null
          started_at: string
          status: string
          trigger_type: string
        }
        Insert: {
          counters?: Json
          created_at?: string
          error_message?: string | null
          finished_at?: string | null
          http_status?: number | null
          id?: string
          source_id?: string | null
          started_at?: string
          status?: string
          trigger_type?: string
        }
        Update: {
          counters?: Json
          created_at?: string
          error_message?: string | null
          finished_at?: string | null
          http_status?: number | null
          id?: string
          source_id?: string | null
          started_at?: string
          status?: string
          trigger_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_status_sync_runs_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "provider_status_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      provider_status_updates: {
        Row: {
          affected_components: Json
          content_hash: string
          created_at: string
          external_id: string
          id: string
          incident_id: string
          message: string
          published_at: string
          source_payload: Json
        }
        Insert: {
          affected_components?: Json
          content_hash: string
          created_at?: string
          external_id: string
          id?: string
          incident_id: string
          message: string
          published_at: string
          source_payload?: Json
        }
        Update: {
          affected_components?: Json
          content_hash?: string
          created_at?: string
          external_id?: string
          id?: string
          incident_id?: string
          message?: string
          published_at?: string
          source_payload?: Json
        }
        Relationships: [
          {
            foreignKeyName: "provider_status_updates_incident_id_fkey"
            columns: ["incident_id"]
            isOneToOne: false
            referencedRelation: "provider_status_incidents"
            referencedColumns: ["id"]
          },
        ]
      }
      provider_webhook_events: {
        Row: {
          error_message: string | null
          event_id: string | null
          event_type: string | null
          headers: Json
          id: string
          payload: Json
          payment_intent_id: string | null
          processed_at: string | null
          provider: string
          provider_reference: string | null
          received_at: string
          status: string
        }
        Insert: {
          error_message?: string | null
          event_id?: string | null
          event_type?: string | null
          headers?: Json
          id?: string
          payload?: Json
          payment_intent_id?: string | null
          processed_at?: string | null
          provider: string
          provider_reference?: string | null
          received_at?: string
          status?: string
        }
        Update: {
          error_message?: string | null
          event_id?: string | null
          event_type?: string | null
          headers?: Json
          id?: string
          payload?: Json
          payment_intent_id?: string | null
          processed_at?: string | null
          provider?: string
          provider_reference?: string | null
          received_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_webhook_events_payment_intent_id_fkey"
            columns: ["payment_intent_id"]
            isOneToOne: false
            referencedRelation: "payment_intents"
            referencedColumns: ["id"]
          },
        ]
      }
      qualification_billing_events: {
        Row: {
          actor_id: string | null
          cause: string
          conversation_id: number
          evidence: Json
          id: number
          occurred_at: string
          organization_id: string
          prompt_version_id: string
          request_id: string
        }
        Insert: {
          actor_id?: string | null
          cause: string
          conversation_id: number
          evidence?: Json
          id?: never
          occurred_at?: string
          organization_id: string
          prompt_version_id: string
          request_id: string
        }
        Update: {
          actor_id?: string | null
          cause?: string
          conversation_id?: number
          evidence?: Json
          id?: never
          occurred_at?: string
          organization_id?: string
          prompt_version_id?: string
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "qualification_billing_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "qualification_billing_events_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "qualification_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      qualification_field_turns: {
        Row: {
          field_key: string
          inbound_message_id: string
          received_at: string
          request_id: string
          skipped: boolean
        }
        Insert: {
          field_key: string
          inbound_message_id: string
          received_at?: string
          request_id: string
          skipped?: boolean
        }
        Update: {
          field_key?: string
          inbound_message_id?: string
          received_at?: string
          request_id?: string
          skipped?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "qualification_field_turns_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "qualification_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      qualification_handoff_notifications: {
        Row: {
          attempts: number
          chatwoot_label_attempts: number
          chatwoot_label_error: string | null
          chatwoot_label_status: string
          conversation_id: string
          created_at: string
          first_sent_at: string | null
          last_error: string | null
          lease_until: string | null
          next_attempt_at: string
          next_label_attempt_at: string
          notify_count: number
          organization_id: string
          provider_message_id: string | null
          reason: string
          request_id: string
          sent_at: string | null
          status: string
        }
        Insert: {
          attempts?: number
          chatwoot_label_attempts?: number
          chatwoot_label_error?: string | null
          chatwoot_label_status?: string
          conversation_id: string
          created_at?: string
          first_sent_at?: string | null
          last_error?: string | null
          lease_until?: string | null
          next_attempt_at?: string
          next_label_attempt_at?: string
          notify_count?: number
          organization_id: string
          provider_message_id?: string | null
          reason: string
          request_id: string
          sent_at?: string | null
          status?: string
        }
        Update: {
          attempts?: number
          chatwoot_label_attempts?: number
          chatwoot_label_error?: string | null
          chatwoot_label_status?: string
          conversation_id?: string
          created_at?: string
          first_sent_at?: string | null
          last_error?: string | null
          lease_until?: string | null
          next_attempt_at?: string
          next_label_attempt_at?: string
          notify_count?: number
          organization_id?: string
          provider_message_id?: string | null
          reason?: string
          request_id?: string
          sent_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "qualification_handoff_notifications_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "qualification_handoff_notifications_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: true
            referencedRelation: "qualification_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      qualification_handoff_offers: {
        Row: {
          conversation_id: string
          message_id: string
          offered_at: string
          organization_id: string
        }
        Insert: {
          conversation_id: string
          message_id: string
          offered_at?: string
          organization_id: string
        }
        Update: {
          conversation_id?: string
          message_id?: string
          offered_at?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "qualification_handoff_offers_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      qualification_requests: {
        Row: {
          booked_at: string | null
          booking_external_id: string | null
          closed_at: string | null
          conversation_id: string
          early_capture_started: boolean
          early_skipped_fields: string[]
          id: string
          lead_fields_snapshot: Json
          objective: string
          opened_at: string
          organization_id: string
          project_id: string
          prompt_version_id: string
          revision: number
          skipped_fields: string[]
          state: Json | null
          status: string
          tree_snapshot: Json
        }
        Insert: {
          booked_at?: string | null
          booking_external_id?: string | null
          closed_at?: string | null
          conversation_id: string
          early_capture_started?: boolean
          early_skipped_fields?: string[]
          id?: string
          lead_fields_snapshot?: Json
          objective: string
          opened_at?: string
          organization_id: string
          project_id: string
          prompt_version_id: string
          revision?: number
          skipped_fields?: string[]
          state?: Json | null
          status?: string
          tree_snapshot: Json
        }
        Update: {
          booked_at?: string | null
          booking_external_id?: string | null
          closed_at?: string | null
          conversation_id?: string
          early_capture_started?: boolean
          early_skipped_fields?: string[]
          id?: string
          lead_fields_snapshot?: Json
          objective?: string
          opened_at?: string
          organization_id?: string
          project_id?: string
          prompt_version_id?: string
          revision?: number
          skipped_fields?: string[]
          state?: Json | null
          status?: string
          tree_snapshot?: Json
        }
        Relationships: [
          {
            foreignKeyName: "qualification_requests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      qualification_runtime_alerts: {
        Row: {
          code: string
          conversation_id: string
          created_at: string
          id: number
          organization_id: string
          project_id: string
        }
        Insert: {
          code: string
          conversation_id: string
          created_at?: string
          id?: never
          organization_id: string
          project_id: string
        }
        Update: {
          code?: string
          conversation_id?: string
          created_at?: string
          id?: never
          organization_id?: string
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "qualification_runtime_alerts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      qualification_runtime_rollouts: {
        Row: {
          bot_model: string | null
          handoff_team_id: number | null
          organization_id: string
          stage: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          bot_model?: string | null
          handoff_team_id?: number | null
          organization_id: string
          stage?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          bot_model?: string | null
          handoff_team_id?: number | null
          organization_id?: string
          stage?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "qualification_runtime_rollouts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      qualification_sql_events: {
        Row: {
          answer_text: string | null
          channel: string | null
          chatwoot_account_id: number | null
          chatwoot_contact_id: number | null
          conversation_id: string
          counts: boolean
          created_at: string
          destination: string
          exit_message_id: string | null
          exit_snapshot: Json
          first_data_field: string | null
          first_data_message_id: string | null
          id: string
          lead_name: string | null
          lead_sequence: number | null
          location_name: string | null
          organization_id: string
          project_id: string | null
          qualified_at: string
          question_key: string
          question_text: string | null
          related_product_name: string | null
          request_id: string | null
          rule_code: string
          skip_reason: string | null
        }
        Insert: {
          answer_text?: string | null
          channel?: string | null
          chatwoot_account_id?: number | null
          chatwoot_contact_id?: number | null
          conversation_id: string
          counts: boolean
          created_at?: string
          destination: string
          exit_message_id?: string | null
          exit_snapshot: Json
          first_data_field?: string | null
          first_data_message_id?: string | null
          id?: string
          lead_name?: string | null
          lead_sequence?: number | null
          location_name?: string | null
          organization_id: string
          project_id?: string | null
          qualified_at: string
          question_key: string
          question_text?: string | null
          related_product_name?: string | null
          request_id?: string | null
          rule_code: string
          skip_reason?: string | null
        }
        Update: {
          answer_text?: string | null
          channel?: string | null
          chatwoot_account_id?: number | null
          chatwoot_contact_id?: number | null
          conversation_id?: string
          counts?: boolean
          created_at?: string
          destination?: string
          exit_message_id?: string | null
          exit_snapshot?: Json
          first_data_field?: string | null
          first_data_message_id?: string | null
          id?: string
          lead_name?: string | null
          lead_sequence?: number | null
          location_name?: string | null
          organization_id?: string
          project_id?: string | null
          qualified_at?: string
          question_key?: string
          question_text?: string | null
          related_product_name?: string | null
          request_id?: string | null
          rule_code?: string
          skip_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "qualification_sql_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "qualification_sql_events_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: true
            referencedRelation: "qualification_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      qualification_turns: {
        Row: {
          action: string
          created_at: string
          id: number
          inbound_message_id: string
          node_key_after: string | null
          node_key_before: string | null
          request_id: string
          response_value: string | null
          revision: number
          selected_option_keys: string[]
        }
        Insert: {
          action: string
          created_at?: string
          id?: never
          inbound_message_id: string
          node_key_after?: string | null
          node_key_before?: string | null
          request_id: string
          response_value?: string | null
          revision: number
          selected_option_keys?: string[]
        }
        Update: {
          action?: string
          created_at?: string
          id?: never
          inbound_message_id?: string
          node_key_after?: string | null
          node_key_before?: string | null
          request_id?: string
          response_value?: string | null
          revision?: number
          selected_option_keys?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "qualification_turns_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "qualification_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      qualified_sql_objections: {
        Row: {
          appointment_id: string | null
          chatwoot_conversation_id: number
          created_at: string
          created_by: string | null
          id: string
          organization_id: string
          qualified_at: string
          qualified_lead_id: number
          reason: string
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          rule_source: string
          sql_event_id: string | null
          status: string
          support_ticket_id: string | null
        }
        Insert: {
          appointment_id?: string | null
          chatwoot_conversation_id: number
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id: string
          qualified_at: string
          qualified_lead_id: number
          reason: string
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          rule_source: string
          sql_event_id?: string | null
          status?: string
          support_ticket_id?: string | null
        }
        Update: {
          appointment_id?: string | null
          chatwoot_conversation_id?: number
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id?: string
          qualified_at?: string
          qualified_lead_id?: number
          reason?: string
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          rule_source?: string
          sql_event_id?: string | null
          status?: string
          support_ticket_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "qualified_sql_objections_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "qualified_sql_objections_support_ticket_id_fkey"
            columns: ["support_ticket_id"]
            isOneToOne: false
            referencedRelation: "support_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      scheduled_appointments: {
        Row: {
          age: number | null
          agency: string | null
          appointment_date: string
          appointment_time: string
          appointment_timezone: string | null
          archive_changed_at: string
          bre_project_id: string | null
          business_timezone: string | null
          city: string | null
          contact_id: string | null
          conversation_id: string | null
          created_at: string
          email: string | null
          full_name: string | null
          id: string
          identification: string | null
          lead_payment_intent_id: string | null
          meeting_id: string | null
          meeting_link: string | null
          metadata: Json
          organization_id: string | null
          phone: string | null
          pre_meeting_email_sent_at: string | null
          pre_meeting_email_status: string | null
          product: string | null
          reminder_5h_sent_at: string | null
          reminder_5h_status: string | null
          requester_timezone: string | null
          source_channel: string | null
          status: string
          updated_at: string
        }
        Insert: {
          age?: number | null
          agency?: string | null
          appointment_date: string
          appointment_time: string
          appointment_timezone?: string | null
          archive_changed_at?: string
          bre_project_id?: string | null
          business_timezone?: string | null
          city?: string | null
          contact_id?: string | null
          conversation_id?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          identification?: string | null
          lead_payment_intent_id?: string | null
          meeting_id?: string | null
          meeting_link?: string | null
          metadata?: Json
          organization_id?: string | null
          phone?: string | null
          pre_meeting_email_sent_at?: string | null
          pre_meeting_email_status?: string | null
          product?: string | null
          reminder_5h_sent_at?: string | null
          reminder_5h_status?: string | null
          requester_timezone?: string | null
          source_channel?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          age?: number | null
          agency?: string | null
          appointment_date?: string
          appointment_time?: string
          appointment_timezone?: string | null
          archive_changed_at?: string
          bre_project_id?: string | null
          business_timezone?: string | null
          city?: string | null
          contact_id?: string | null
          conversation_id?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          identification?: string | null
          lead_payment_intent_id?: string | null
          meeting_id?: string | null
          meeting_link?: string | null
          metadata?: Json
          organization_id?: string | null
          phone?: string | null
          pre_meeting_email_sent_at?: string | null
          pre_meeting_email_status?: string | null
          product?: string | null
          reminder_5h_sent_at?: string | null
          reminder_5h_status?: string | null
          requester_timezone?: string | null
          source_channel?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "scheduled_appointments_lead_payment_intent_id_fkey"
            columns: ["lead_payment_intent_id"]
            isOneToOne: false
            referencedRelation: "lead_payment_intents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scheduled_appointments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      staging_team_email_recipients: {
        Row: {
          added_by: string | null
          created_at: string
          email: string
          organization_id: string | null
          source: string
        }
        Insert: {
          added_by?: string | null
          created_at?: string
          email: string
          organization_id?: string | null
          source: string
        }
        Update: {
          added_by?: string | null
          created_at?: string
          email?: string
          organization_id?: string | null
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "staging_team_email_recipients_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      step_up_challenges: {
        Row: {
          action_type: string
          consumed_at: string | null
          created_at: string
          expires_at: string
          id: string
          payload_hash: string
          resource_id: string | null
          resource_type: string | null
          user_id: string
          verified_at: string | null
        }
        Insert: {
          action_type: string
          consumed_at?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          payload_hash: string
          resource_id?: string | null
          resource_type?: string | null
          user_id: string
          verified_at?: string | null
        }
        Update: {
          action_type?: string
          consumed_at?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          payload_hash?: string
          resource_id?: string | null
          resource_type?: string | null
          user_id?: string
          verified_at?: string | null
        }
        Relationships: []
      }
      subscription_plans: {
        Row: {
          annual_discount_percent: number
          annual_price_usd: number | null
          code: string
          created_at: string
          display_order: number
          extra_lead_price_usd: number
          extra_whatsapp_message_price_usd: number
          features: Json
          id: string
          included_qualified_leads: number
          included_whatsapp_messages: number
          is_active: boolean
          is_popular: boolean
          iva_included: boolean
          metadata: Json
          monthly_price_usd: number
          name: string
          support_level: string
          updated_at: string
        }
        Insert: {
          annual_discount_percent?: number
          annual_price_usd?: number | null
          code: string
          created_at?: string
          display_order?: number
          extra_lead_price_usd: number
          extra_whatsapp_message_price_usd?: number
          features?: Json
          id?: string
          included_qualified_leads: number
          included_whatsapp_messages?: number
          is_active?: boolean
          is_popular?: boolean
          iva_included?: boolean
          metadata?: Json
          monthly_price_usd: number
          name: string
          support_level?: string
          updated_at?: string
        }
        Update: {
          annual_discount_percent?: number
          annual_price_usd?: number | null
          code?: string
          created_at?: string
          display_order?: number
          extra_lead_price_usd?: number
          extra_whatsapp_message_price_usd?: number
          features?: Json
          id?: string
          included_qualified_leads?: number
          included_whatsapp_messages?: number
          is_active?: boolean
          is_popular?: boolean
          iva_included?: boolean
          metadata?: Json
          monthly_price_usd?: number
          name?: string
          support_level?: string
          updated_at?: string
        }
        Relationships: []
      }
      support_channels: {
        Row: {
          assigned_owner_id: string | null
          channel_type: string
          created_at: string
          destination: string
          id: string
          label: string
          migrated_at: string | null
          notes: string | null
          organization_id: string | null
          status: string
          updated_at: string
        }
        Insert: {
          assigned_owner_id?: string | null
          channel_type: string
          created_at?: string
          destination: string
          id?: string
          label: string
          migrated_at?: string | null
          notes?: string | null
          organization_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          assigned_owner_id?: string | null
          channel_type?: string
          created_at?: string
          destination?: string
          id?: string
          label?: string
          migrated_at?: string | null
          notes?: string | null
          organization_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_channels_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      support_ticket_attachments: {
        Row: {
          content_type: string
          created_at: string
          file_name: string
          id: string
          size_bytes: number
          storage_path: string
          ticket_id: string
          update_id: string | null
          uploaded_by: string | null
          visible_to_customer: boolean
        }
        Insert: {
          content_type: string
          created_at?: string
          file_name: string
          id?: string
          size_bytes: number
          storage_path: string
          ticket_id: string
          update_id?: string | null
          uploaded_by?: string | null
          visible_to_customer?: boolean
        }
        Update: {
          content_type?: string
          created_at?: string
          file_name?: string
          id?: string
          size_bytes?: number
          storage_path?: string
          ticket_id?: string
          update_id?: string | null
          uploaded_by?: string | null
          visible_to_customer?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "support_ticket_attachments_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "support_tickets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_ticket_attachments_update_id_fkey"
            columns: ["update_id"]
            isOneToOne: false
            referencedRelation: "support_ticket_updates"
            referencedColumns: ["id"]
          },
        ]
      }
      support_ticket_updates: {
        Row: {
          actor_user_id: string | null
          body: string | null
          created_at: string
          id: string
          is_internal: boolean
          metadata: Json
          ticket_id: string
          update_type: string
        }
        Insert: {
          actor_user_id?: string | null
          body?: string | null
          created_at?: string
          id?: string
          is_internal?: boolean
          metadata?: Json
          ticket_id: string
          update_type: string
        }
        Update: {
          actor_user_id?: string | null
          body?: string | null
          created_at?: string
          id?: string
          is_internal?: boolean
          metadata?: Json
          ticket_id?: string
          update_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_ticket_updates_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "support_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      support_tickets: {
        Row: {
          assigned_to: string | null
          auto_closed_at: string | null
          category: string
          closed_at: string | null
          closure_reason: string | null
          contact_email: string | null
          contact_name: string | null
          contact_phone: string | null
          created_at: string
          created_by: string | null
          customer_reminder_sent_at: string | null
          description: string
          first_responded_at: string | null
          first_response_due_at: string | null
          id: string
          last_customer_reply_at: string | null
          module: string
          organization_id: string
          paused_at: string | null
          paused_business_minutes: number
          priority: string
          reopened_count: number
          requester_user_id: string | null
          resolution_due_at: string | null
          resolution_notes: string | null
          resolved_at: string | null
          should_be_bug: boolean
          should_be_faq: boolean
          should_be_improvement: boolean
          should_be_video: boolean
          source_channel: string
          status: string
          ticket_number: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          assigned_to?: string | null
          auto_closed_at?: string | null
          category: string
          closed_at?: string | null
          closure_reason?: string | null
          contact_email?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          created_at?: string
          created_by?: string | null
          customer_reminder_sent_at?: string | null
          description: string
          first_responded_at?: string | null
          first_response_due_at?: string | null
          id?: string
          last_customer_reply_at?: string | null
          module: string
          organization_id: string
          paused_at?: string | null
          paused_business_minutes?: number
          priority?: string
          reopened_count?: number
          requester_user_id?: string | null
          resolution_due_at?: string | null
          resolution_notes?: string | null
          resolved_at?: string | null
          should_be_bug?: boolean
          should_be_faq?: boolean
          should_be_improvement?: boolean
          should_be_video?: boolean
          source_channel?: string
          status?: string
          ticket_number?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          assigned_to?: string | null
          auto_closed_at?: string | null
          category?: string
          closed_at?: string | null
          closure_reason?: string | null
          contact_email?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          created_at?: string
          created_by?: string | null
          customer_reminder_sent_at?: string | null
          description?: string
          first_responded_at?: string | null
          first_response_due_at?: string | null
          id?: string
          last_customer_reply_at?: string | null
          module?: string
          organization_id?: string
          paused_at?: string | null
          paused_business_minutes?: number
          priority?: string
          reopened_count?: number
          requester_user_id?: string | null
          resolution_due_at?: string | null
          resolution_notes?: string | null
          resolved_at?: string | null
          should_be_bug?: boolean
          should_be_faq?: boolean
          should_be_improvement?: boolean
          should_be_video?: boolean
          source_channel?: string
          status?: string
          ticket_number?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "support_tickets_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      tax_documents: {
        Row: {
          billing_period_id: string | null
          checkout_intent_id: string | null
          concept: string
          created_at: string
          currency: string
          customer_address: string | null
          customer_email: string | null
          customer_name: string | null
          customer_tax_id: string | null
          customer_tax_id_country: string
          document_number: string | null
          document_type: string
          due_date: string | null
          email_message_id: string | null
          emailed_at: string | null
          external_url: string | null
          id: string
          invoice_number: string
          issue_date: string | null
          issued_at: string | null
          line_items: Json
          metadata: Json
          one_time_charge_id: string | null
          organization_id: string | null
          payment_intent_id: string | null
          pdf_storage_path: string | null
          period_end: string | null
          period_start: string | null
          seller_snapshot: Json
          sri_access_key: string | null
          sri_authorization_number: string | null
          status: string
          subtotal_usd: number
          tax_usd: number
          total_usd: number
          updated_at: string
          xml_storage_path: string | null
        }
        Insert: {
          billing_period_id?: string | null
          checkout_intent_id?: string | null
          concept?: string
          created_at?: string
          currency?: string
          customer_address?: string | null
          customer_email?: string | null
          customer_name?: string | null
          customer_tax_id?: string | null
          customer_tax_id_country?: string
          document_number?: string | null
          document_type?: string
          due_date?: string | null
          email_message_id?: string | null
          emailed_at?: string | null
          external_url?: string | null
          id?: string
          invoice_number?: string
          issue_date?: string | null
          issued_at?: string | null
          line_items?: Json
          metadata?: Json
          one_time_charge_id?: string | null
          organization_id?: string | null
          payment_intent_id?: string | null
          pdf_storage_path?: string | null
          period_end?: string | null
          period_start?: string | null
          seller_snapshot?: Json
          sri_access_key?: string | null
          sri_authorization_number?: string | null
          status?: string
          subtotal_usd?: number
          tax_usd?: number
          total_usd?: number
          updated_at?: string
          xml_storage_path?: string | null
        }
        Update: {
          billing_period_id?: string | null
          checkout_intent_id?: string | null
          concept?: string
          created_at?: string
          currency?: string
          customer_address?: string | null
          customer_email?: string | null
          customer_name?: string | null
          customer_tax_id?: string | null
          customer_tax_id_country?: string
          document_number?: string | null
          document_type?: string
          due_date?: string | null
          email_message_id?: string | null
          emailed_at?: string | null
          external_url?: string | null
          id?: string
          invoice_number?: string
          issue_date?: string | null
          issued_at?: string | null
          line_items?: Json
          metadata?: Json
          one_time_charge_id?: string | null
          organization_id?: string | null
          payment_intent_id?: string | null
          pdf_storage_path?: string | null
          period_end?: string | null
          period_start?: string | null
          seller_snapshot?: Json
          sri_access_key?: string | null
          sri_authorization_number?: string | null
          status?: string
          subtotal_usd?: number
          tax_usd?: number
          total_usd?: number
          updated_at?: string
          xml_storage_path?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tax_documents_billing_period_id_fkey"
            columns: ["billing_period_id"]
            isOneToOne: false
            referencedRelation: "organization_billing_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tax_documents_checkout_intent_id_fkey"
            columns: ["checkout_intent_id"]
            isOneToOne: false
            referencedRelation: "checkout_intents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tax_documents_one_time_charge_id_fkey"
            columns: ["one_time_charge_id"]
            isOneToOne: false
            referencedRelation: "organization_one_time_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tax_documents_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tax_documents_payment_intent_id_fkey"
            columns: ["payment_intent_id"]
            isOneToOne: false
            referencedRelation: "payment_intents"
            referencedColumns: ["id"]
          },
        ]
      }
      terms_acceptances: {
        Row: {
          accepted_at: string
          checkout_intent_id: string
          created_at: string
          id: string
          ip_address: string | null
          metadata: Json
          organization_id: string | null
          terms_document_id: string
          user_agent: string | null
          user_id: string | null
        }
        Insert: {
          accepted_at?: string
          checkout_intent_id: string
          created_at?: string
          id?: string
          ip_address?: string | null
          metadata?: Json
          organization_id?: string | null
          terms_document_id: string
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          accepted_at?: string
          checkout_intent_id?: string
          created_at?: string
          id?: string
          ip_address?: string | null
          metadata?: Json
          organization_id?: string | null
          terms_document_id?: string
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "terms_acceptances_checkout_intent_id_fkey"
            columns: ["checkout_intent_id"]
            isOneToOne: false
            referencedRelation: "checkout_intents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "terms_acceptances_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "terms_acceptances_terms_document_id_fkey"
            columns: ["terms_document_id"]
            isOneToOne: false
            referencedRelation: "terms_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      terms_documents: {
        Row: {
          code: string
          content_md: string
          created_at: string
          created_by: string | null
          effective_at: string
          id: string
          metadata: Json
          status: string
          title: string
          updated_at: string
          version: string
        }
        Insert: {
          code: string
          content_md: string
          created_at?: string
          created_by?: string | null
          effective_at?: string
          id?: string
          metadata?: Json
          status?: string
          title: string
          updated_at?: string
          version: string
        }
        Update: {
          code?: string
          content_md?: string
          created_at?: string
          created_by?: string | null
          effective_at?: string
          id?: string
          metadata?: Json
          status?: string
          title?: string
          updated_at?: string
          version?: string
        }
        Relationships: []
      }
      trial_cleanup_events: {
        Row: {
          created_at: string
          details: Json
          email_fingerprint: string
          id: string
          organization_id: string | null
          outcome: string
        }
        Insert: {
          created_at?: string
          details?: Json
          email_fingerprint: string
          id?: string
          organization_id?: string | null
          outcome: string
        }
        Update: {
          created_at?: string
          details?: Json
          email_fingerprint?: string
          id?: string
          organization_id?: string | null
          outcome?: string
        }
        Relationships: []
      }
      trial_identity_registry: {
        Row: {
          admin_override_at: string | null
          admin_override_by: string | null
          created_at: string
          email_fingerprint: string
          first_reserved_at: string
          id: string
          last_outcome: string | null
          metadata: Json
          organization_id: string | null
          state: string
          trial_started_at: string | null
          updated_at: string
        }
        Insert: {
          admin_override_at?: string | null
          admin_override_by?: string | null
          created_at?: string
          email_fingerprint: string
          first_reserved_at?: string
          id?: string
          last_outcome?: string | null
          metadata?: Json
          organization_id?: string | null
          state?: string
          trial_started_at?: string | null
          updated_at?: string
        }
        Update: {
          admin_override_at?: string | null
          admin_override_by?: string | null
          created_at?: string
          email_fingerprint?: string
          first_reserved_at?: string
          id?: string
          last_outcome?: string | null
          metadata?: Json
          organization_id?: string | null
          state?: string
          trial_started_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "trial_identity_registry_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      trial_lifecycle_events: {
        Row: {
          checkout_intent_id: string | null
          created_at: string
          details: Json
          event_name: string
          id: string
          identity_fingerprint: string | null
          occurred_at: string
          organization_id: string | null
        }
        Insert: {
          checkout_intent_id?: string | null
          created_at?: string
          details?: Json
          event_name: string
          id?: string
          identity_fingerprint?: string | null
          occurred_at?: string
          organization_id?: string | null
        }
        Update: {
          checkout_intent_id?: string | null
          created_at?: string
          details?: Json
          event_name?: string
          id?: string
          identity_fingerprint?: string | null
          occurred_at?: string
          organization_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "trial_lifecycle_events_checkout_intent_id_fkey"
            columns: ["checkout_intent_id"]
            isOneToOne: false
            referencedRelation: "checkout_intents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trial_lifecycle_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      trial_registration_attempts: {
        Row: {
          created_at: string
          details: Json
          email_domain: string | null
          email_fingerprint: string | null
          id: number
          ip_address: unknown
          outcome: string
          user_agent: string | null
        }
        Insert: {
          created_at?: string
          details?: Json
          email_domain?: string | null
          email_fingerprint?: string | null
          id?: never
          ip_address?: unknown
          outcome: string
          user_agent?: string | null
        }
        Update: {
          created_at?: string
          details?: Json
          email_domain?: string | null
          email_fingerprint?: string | null
          id?: never
          ip_address?: unknown
          outcome?: string
          user_agent?: string | null
        }
        Relationships: []
      }
      trial_registration_requests: {
        Row: {
          admin_email: string
          business_name: string
          consumed_at: string | null
          consumed_auth_user_id: string | null
          consumed_organization_id: string | null
          created_at: string
          email_fingerprint: string
          expires_at: string
          id: string
          ip_address: string | null
          metadata: Json
          status: string
          terms_document_id: string | null
          token_hash: string
          updated_at: string
          user_agent: string | null
        }
        Insert: {
          admin_email: string
          business_name: string
          consumed_at?: string | null
          consumed_auth_user_id?: string | null
          consumed_organization_id?: string | null
          created_at?: string
          email_fingerprint: string
          expires_at: string
          id?: string
          ip_address?: string | null
          metadata?: Json
          status?: string
          terms_document_id?: string | null
          token_hash: string
          updated_at?: string
          user_agent?: string | null
        }
        Update: {
          admin_email?: string
          business_name?: string
          consumed_at?: string | null
          consumed_auth_user_id?: string | null
          consumed_organization_id?: string | null
          created_at?: string
          email_fingerprint?: string
          expires_at?: string
          id?: string
          ip_address?: string | null
          metadata?: Json
          status?: string
          terms_document_id?: string | null
          token_hash?: string
          updated_at?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "trial_registration_requests_consumed_organization_id_fkey"
            columns: ["consumed_organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trial_registration_requests_terms_document_id_fkey"
            columns: ["terms_document_id"]
            isOneToOne: false
            referencedRelation: "terms_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      user_identity_history: {
        Row: {
          changed_by: string | null
          created_at: string
          display_name: string | null
          email: string | null
          id: number
          source: string
          user_id: string
          valid_from: string
          valid_to: string | null
        }
        Insert: {
          changed_by?: string | null
          created_at?: string
          display_name?: string | null
          email?: string | null
          id?: never
          source?: string
          user_id: string
          valid_from?: string
          valid_to?: string | null
        }
        Update: {
          changed_by?: string | null
          created_at?: string
          display_name?: string | null
          email?: string | null
          id?: never
          source?: string
          user_id?: string
          valid_from?: string
          valid_to?: string | null
        }
        Relationships: []
      }
      user_profiles: {
        Row: {
          business_name: string | null
          created_at: string
          current_organization_id: string | null
          display_name: string | null
          email: string
          id: string
          onboarding_metadata: Json
          role: Database["public"]["Enums"]["app_role"]
          updated_at: string
        }
        Insert: {
          business_name?: string | null
          created_at?: string
          current_organization_id?: string | null
          display_name?: string | null
          email: string
          id: string
          onboarding_metadata?: Json
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
        }
        Update: {
          business_name?: string | null
          created_at?: string
          current_organization_id?: string | null
          display_name?: string | null
          email?: string
          id?: string
          onboarding_metadata?: Json
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_profiles_current_organization_id_fkey"
            columns: ["current_organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      website_whatsapp_invites: {
        Row: {
          chatwoot_account_id: number
          chatwoot_conversation_id: number
          chatwoot_inbox_id: number | null
          created_at: string
          detail: string | null
          id: string
          organization_id: string
          status: string
        }
        Insert: {
          chatwoot_account_id: number
          chatwoot_conversation_id: number
          chatwoot_inbox_id?: number | null
          created_at?: string
          detail?: string | null
          id?: string
          organization_id: string
          status?: string
        }
        Update: {
          chatwoot_account_id?: number
          chatwoot_conversation_id?: number
          chatwoot_inbox_id?: number | null
          created_at?: string
          detail?: string | null
          id?: string
          organization_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "website_whatsapp_invites_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_message_prices: {
        Row: {
          category: string
          country_code: string
          created_at: string
          created_by: string | null
          created_by_email: string
          effective_from: string
          id: string
          price_usd: number
          reason: string
          source: string
          superseded_at: string | null
        }
        Insert: {
          category: string
          country_code: string
          created_at?: string
          created_by?: string | null
          created_by_email?: string
          effective_from?: string
          id?: string
          price_usd: number
          reason?: string
          source?: string
          superseded_at?: string | null
        }
        Update: {
          category?: string
          country_code?: string
          created_at?: string
          created_by?: string | null
          created_by_email?: string
          effective_from?: string
          id?: string
          price_usd?: number
          reason?: string
          source?: string
          superseded_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_message_prices_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "whatsapp_pricing_countries"
            referencedColumns: ["country_code"]
          },
        ]
      }
      whatsapp_pricing_countries: {
        Row: {
          calling_prefixes: string[]
          country_code: string
          created_at: string
          is_active: boolean
          meta_market: string
          name_es: string
        }
        Insert: {
          calling_prefixes?: string[]
          country_code: string
          created_at?: string
          is_active?: boolean
          meta_market: string
          name_es: string
        }
        Update: {
          calling_prefixes?: string[]
          country_code?: string
          created_at?: string
          is_active?: boolean
          meta_market?: string
          name_es?: string
        }
        Relationships: []
      }
      whatsapp_templates: {
        Row: {
          body_text: string
          buttons: Json
          category: string | null
          category_requested: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          footer_text: string
          header_text: string
          id: string
          language: string
          last_synced_at: string | null
          meta_template_id: string | null
          name: string
          organization_id: string
          origin: string
          parameter_format: string
          quality_score: string | null
          rejected_reason: string | null
          status: string
          updated_at: string
          variables: Json
          waba_id: string
        }
        Insert: {
          body_text?: string
          buttons?: Json
          category?: string | null
          category_requested?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          footer_text?: string
          header_text?: string
          id?: string
          language: string
          last_synced_at?: string | null
          meta_template_id?: string | null
          name: string
          organization_id: string
          origin?: string
          parameter_format?: string
          quality_score?: string | null
          rejected_reason?: string | null
          status?: string
          updated_at?: string
          variables?: Json
          waba_id: string
        }
        Update: {
          body_text?: string
          buttons?: Json
          category?: string | null
          category_requested?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          footer_text?: string
          header_text?: string
          id?: string
          language?: string
          last_synced_at?: string | null
          meta_template_id?: string | null
          name?: string
          organization_id?: string
          origin?: string
          parameter_format?: string
          quality_score?: string | null
          rejected_reason?: string | null
          status?: string
          updated_at?: string
          variables?: Json
          waba_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_templates_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_member_invitation: {
        Args: {
          p_actor_user_id: string
          p_organization_id: string
          p_user_id: string
        }
        Returns: Json
      }
      admin_publish_terms_document: {
        Args: {
          p_actor: string
          p_base_document_id: string
          p_code: string
          p_content_md: string
          p_origin?: Json
          p_reason: string
          p_title: string
          p_version: string
        }
        Returns: Json
      }
      admin_reopen_payment_review_state: {
        Args: {
          p_payment_intent_id: string
          p_reason: string
          p_reviewer_user_id: string
        }
        Returns: Json
      }
      admin_search_contact_purge_candidates: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_organization_id: string
          p_query?: string
        }
        Returns: {
          chatwoot_account_id: number
          chatwoot_contact_id: number
          contact_name: string
          conversation_count: number
          conversation_ids: number[]
          email: string
          identifier: string
          last_activity_at: string
          latest_channel: string
          latest_conversation_id: number
          latest_conversation_status: string
          latest_inbox_name: string
          organization_id: string
          organization_name: string
          phone_number: string
        }[]
      }
      admin_set_whatsapp_prices: {
        Args: {
          p_actor: string
          p_actor_email: string
          p_changes: Json
          p_reason: string
          p_source: string
        }
        Returns: number
      }
      advisor_on_shift_at: {
        Args: {
          p_at?: string
          p_settings: Database["public"]["Tables"]["organization_member_lead_settings"]["Row"]
          p_timezone: string
        }
        Returns: boolean
      }
      app_environment: { Args: never; Returns: string }
      apply_discount_to_organization: {
        Args: { p_code: string; p_note?: string; p_organization_id: string }
        Returns: Json
      }
      approve_lead_availability_request: {
        Args: {
          p_decided_by: string
          p_note?: string
          p_plan: Json
          p_request_id: string
        }
        Returns: Json
      }
      approve_one_time_charge_payment: {
        Args: {
          p_internal_comment?: string
          p_payment_intent_id: string
          p_reviewer_user_id?: string
          p_source?: string
        }
        Returns: Json
      }
      approve_recurring_billing_payment: {
        Args: {
          p_internal_comment?: string
          p_payment_intent_id: string
          p_reviewer_user_id?: string
          p_source?: string
        }
        Returns: Json
      }
      approve_trial_conversion_payment: {
        Args: {
          p_internal_comment?: string
          p_payment_intent_id: string
          p_provider_patch?: Json
          p_reviewer_user_id?: string
          p_source?: string
          p_visible_comment?: string
        }
        Returns: Json
      }
      assign_lead_to_advisor: {
        Args: {
          p_bre_project_id?: string
          p_conversation_id: string
          p_organization_id: string
          p_product_value?: string
        }
        Returns: string
      }
      assign_lead_to_member: {
        Args: {
          p_conversation_id: string
          p_organization_id: string
          p_user_id: string
        }
        Returns: Json
      }
      attend_reminder_candidates: {
        Args: { p_limit?: number }
        Returns: {
          advisor_email: string
          advisor_name: string
          advisor_settings: Json
          advisor_user_id: string
          agenda_weekly_hours: Json
          assigned_at: string
          assignment_id: string
          clock_started_at: string
          contact_attributes: Json
          conversation_id: string
          failed_attempts: number
          lead_name: string
          organization_id: string
          organization_name: string
          origin: string
          product: string
          threshold_hours: number
          timezone: string
        }[]
      }
      authorize_qualification_booking: {
        Args: { p_request_id: string }
        Returns: Json
      }
      billing_has_active_hold: {
        Args: { p_billing_period_id: string; p_now?: string }
        Returns: boolean
      }
      billing_safe_timezone: { Args: { p_timezone: string }; Returns: string }
      bre_archive_catalog_job: {
        Args: { message_id: number }
        Returns: boolean
      }
      bre_archive_scrape_job: { Args: { message_id: number }; Returns: boolean }
      bre_enqueue_catalog_job: { Args: { message: Json }; Returns: number }
      bre_enqueue_scrape_job: { Args: { message: Json }; Returns: number }
      bre_read_catalog_jobs: {
        Args: { quantity?: number; visibility_timeout?: number }
        Returns: {
          enqueued_at: string
          headers: Json
          message: Json
          msg_id: number
          read_ct: number
          vt: string
        }[]
      }
      bre_read_scrape_jobs: {
        Args: { quantity?: number; visibility_timeout?: number }
        Returns: {
          enqueued_at: string
          headers: Json
          message: Json
          msg_id: number
          read_ct: number
          vt: string
        }[]
      }
      bre_search_catalog: {
        Args: {
          p_embedding: string
          p_match_count?: number
          p_min_similarity?: number
          p_project_id: string
        }
        Returns: {
          chunk_id: string
          content: string
          heading: string
          similarity: number
          source_label: string
        }[]
      }
      campaign_business_pricing_country: {
        Args: { p_organization_id: string }
        Returns: string
      }
      campaign_channel_kind: {
        Args: { p_channel_type: string }
        Returns: string
      }
      campaign_channel_supports_window: {
        Args: { p_kind: string }
        Returns: boolean
      }
      campaign_channel_window_hours: {
        Args: { p_kind: string }
        Returns: number
      }
      campaign_conversation_candidates: {
        Args: { p_filters?: Json; p_mode: string; p_organization_id: string }
        Returns: {
          channel: string
          chatwoot_contact_id: number
          chatwoot_conversation_id: number
          contact_name: string
          labels: string[]
          last_incoming_at: string
          phone_e164: string
          window_expires_at: string
        }[]
      }
      campaign_cost_category: {
        Args: { p_channel: string; p_kind: string; p_template_category: string }
        Returns: string
      }
      campaign_cost_estimate: {
        Args: {
          p_campaign_id?: string
          p_filters?: Json
          p_kind: string
          p_organization_id: string
          p_template_id?: string
        }
        Returns: Json
      }
      campaign_cost_summary: {
        Args: {
          p_filters?: Json
          p_from?: string
          p_organization_id: string
          p_to?: string
        }
        Returns: Json
      }
      campaign_email_audience: {
        Args: { p_filters?: Json; p_organization_id: string }
        Returns: {
          channel: string
          chatwoot_contact_id: number
          chatwoot_conversation_id: number
          contact_name: string
          email: string
          labels: string[]
          last_incoming_at: string
        }[]
      }
      campaign_email_audience_stats: {
        Args: { p_filters?: Json; p_organization_id: string }
        Returns: Json
      }
      campaign_email_candidates: {
        Args: { p_filters?: Json; p_organization_id: string }
        Returns: {
          channel: string
          chatwoot_contact_id: number
          chatwoot_conversation_id: number
          contact_name: string
          email: string
          labels: string[]
          last_incoming_at: string
        }[]
      }
      campaign_email_variable_coverage: {
        Args: {
          p_campaign_id?: string
          p_filters?: Json
          p_keys?: string[]
          p_mapping?: Json
          p_organization_id: string
        }
        Returns: Json
      }
      campaign_lead_fields: {
        Args: { p_conversation_id: number; p_organization_id: string }
        Returns: Json
      }
      campaign_materialize_conversation_recipients: {
        Args: { p_campaign_id: string; p_max: number }
        Returns: number
      }
      campaign_materialize_email_recipients: {
        Args: { p_campaign_id: string; p_max: number }
        Returns: number
      }
      campaign_schedule_batches: {
        Args: { p_campaign_id: string; p_start: string }
        Returns: number
      }
      campaign_stats: {
        Args: { p_campaign_ids?: string[]; p_organization_id: string }
        Returns: {
          campaign_id: string
          failed: number
          next_batch_at: string
          pending: number
          replied: number
          sent: number
          skipped: number
          total: number
        }[]
      }
      campaign_variable_coverage: {
        Args: {
          p_campaign_id?: string
          p_filters?: Json
          p_keys?: string[]
          p_kind: string
          p_mapping?: Json
          p_organization_id: string
        }
        Returns: Json
      }
      campaign_window_audience: {
        Args: {
          p_filters?: Json
          p_limit?: number
          p_offset?: number
          p_organization_id: string
        }
        Returns: Json
      }
      can_access_organization_data: {
        Args: { p_organization_id: string }
        Returns: boolean
      }
      can_run_organization_automation: {
        Args: { p_organization_id: string }
        Returns: boolean
      }
      chatwoot_test_instance_accounts: {
        Args: never
        Returns: {
          host: string
          organization_id: string
          unreachable_since: string
        }[]
      }
      chatwoot_url_host: { Args: { p_url: string }; Returns: string }
      check_cron_heartbeats: {
        Args: { p_alert_cooldown_hours?: number; p_stale_multiplier?: number }
        Returns: {
          consecutive_failures: number
          expected_interval_minutes: number
          job_name: string
          last_error: string
          minutes_since_success: number
          should_alert: boolean
        }[]
      }
      check_has_internal_role: {
        Args: { p_role_codes: string[] }
        Returns: boolean
      }
      check_is_platform_admin: { Args: never; Returns: boolean }
      checkout_id_from_public_token: {
        Args: { p_token: string }
        Returns: string
      }
      claim_billing_notification_deliveries: {
        Args: { p_limit?: number; p_now?: string }
        Returns: {
          attempt_count: number
          billing_period_id: string | null
          bounced_at: string | null
          channel: string
          complained_at: string | null
          created_at: string
          cycle_due_at: string
          delivered_at: string | null
          event_code: string
          fallback_email: string | null
          id: string
          idempotency_key: string
          last_error: string | null
          locked_at: string | null
          next_attempt_at: string | null
          one_time_charge_id: string | null
          organization_id: string
          payload: Json
          payment_rail: string
          provider_event_id: string | null
          recipient_email: string
          recipient_source: string
          reply_token_expires_at: string | null
          reply_token_hash: string | null
          resend_email_id: string | null
          scheduled_for: string
          sent_at: string | null
          status: string
          subject: string | null
          template_code: string
          template_version: number
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "billing_notification_deliveries"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_bot_event_deliveries: {
        Args: { p_delivery_id?: string; p_limit?: number }
        Returns: {
          attempts: number
          chatwoot_conversation_id: number | null
          chatwoot_message_id: number
          created_at: string
          delivered_at: string | null
          execution_claimed_at: string | null
          id: string
          last_error: string | null
          last_http_status: number | null
          lease_until: string | null
          next_attempt_at: string
          organization_id: string
          payload: Json
          status: string
          updated_at: string
          workflow_key: string
        }[]
        SetofOptions: {
          from: "*"
          to: "bot_event_deliveries"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_bot_event_execution: {
        Args: { p_delivery_id: string }
        Returns: boolean
      }
      claim_campaign_advisor_routes: {
        Args: { p_limit?: number }
        Returns: {
          advisor_user_id: string
          campaign_id: string
          conversation_id: string
          organization_id: string
          recipient_id: string
        }[]
      }
      claim_campaign_recipients: {
        Args: { p_limit?: number }
        Returns: {
          attempts: number
          campaign_id: string
          channel: string
          chatwoot_conversation_id: number
          display_name: string
          kind: string
          message_text: string
          organization_id: string
          phone_e164: string
          recipient_id: string
          source_data: Json
          template_body: string
          template_header: string
          template_language: string
          template_name: string
          variable_mapping: Json
        }[]
      }
      claim_channel_off_notice: {
        Args: {
          p_chatwoot_account_id: number
          p_conversation_id: number
          p_inbox_id: number
          p_organization_id: string
          p_window_hours?: number
        }
        Returns: string
      }
      claim_due_followups: {
        Args: { p_limit?: number }
        Returns: {
          bre_project_id: string
          channel: string
          chatwoot_api_token: string
          conversation_id: string
          enrolled: boolean
          followup_id: string
          followup_key: string
          message: string
          organization_id: string
          url_chatwoot: string
        }[]
      }
      claim_due_lead_payments: {
        Args: { p_limit?: number }
        Returns: {
          bre_project_id: string
          chatwoot_api_token: string
          conversation_id: string
          lead_payment_intent_id: string
          organization_id: string
          step_key: string
          url_chatwoot: string
        }[]
      }
      claim_email_campaign_recipients: {
        Args: { p_total?: number }
        Returns: {
          attempts: number
          audience_source: string
          campaign_id: string
          chatwoot_conversation_id: number
          display_name: string
          email: string
          email_snapshot: Json
          organization_id: string
          per_minute: number
          recipient_id: string
          reply_to: string
          sender_name: string
          source_data: Json
          variable_mapping: Json
        }[]
      }
      claim_lead_on_action: {
        Args: {
          p_conversation_id: string
          p_organization_id: string
          p_user_id: string
        }
        Returns: string
      }
      claim_lead_team_notices: {
        Args: { p_id?: string; p_limit?: number }
        Returns: {
          advisor_user_id: string | null
          attempts: number
          conversation_id: string
          created_at: string
          detail: string | null
          id: string
          kind: string
          last_error: string | null
          lease_until: string | null
          next_attempt_at: string
          organization_id: string
          product_hint: string | null
          project_id: string | null
          provider_message_id: string | null
          reason: string
          sent_at: string | null
          status: string
        }[]
        SetofOptions: {
          from: "*"
          to: "lead_team_notices"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_my_pending_invitation: { Args: never; Returns: Json }
      claim_qualification_handoff_labels: {
        Args: { p_limit?: number; p_request_id?: string }
        Returns: {
          attempts: number
          chatwoot_label_attempts: number
          chatwoot_label_error: string | null
          chatwoot_label_status: string
          conversation_id: string
          created_at: string
          first_sent_at: string | null
          last_error: string | null
          lease_until: string | null
          next_attempt_at: string
          next_label_attempt_at: string
          notify_count: number
          organization_id: string
          provider_message_id: string | null
          reason: string
          request_id: string
          sent_at: string | null
          status: string
        }[]
        SetofOptions: {
          from: "*"
          to: "qualification_handoff_notifications"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_qualification_handoff_notifications: {
        Args: { p_limit?: number; p_request_id?: string }
        Returns: {
          attempts: number
          chatwoot_label_attempts: number
          chatwoot_label_error: string | null
          chatwoot_label_status: string
          conversation_id: string
          created_at: string
          first_sent_at: string | null
          last_error: string | null
          lease_until: string | null
          next_attempt_at: string
          next_label_attempt_at: string
          notify_count: number
          organization_id: string
          provider_message_id: string | null
          reason: string
          request_id: string
          sent_at: string | null
          status: string
        }[]
        SetofOptions: {
          from: "*"
          to: "qualification_handoff_notifications"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_website_whatsapp_invite: {
        Args: {
          p_chatwoot_account_id: number
          p_conversation_id: number
          p_inbox_id: number
          p_message_id?: number
          p_organization_id: string
        }
        Returns: string
      }
      cleanup_provider_status_sync_runs: { Args: never; Returns: number }
      cleanup_stale_checkout_requests: { Args: never; Returns: Json }
      close_due_billing_periods: { Args: never; Returns: number }
      close_lead_assignment: {
        Args: { p_conversation_id: string; p_organization_id: string }
        Returns: number
      }
      close_lead_to_history: {
        Args: {
          p_actor_user_id?: string
          p_conversation_id: string
          p_credited_user_id: string
          p_on_behalf_of_user_id?: string
          p_organization_id: string
          p_outcome: string
        }
        Returns: string
      }
      commit_qualification_turn: {
        Args: {
          p_action: string
          p_expected_revision: number
          p_message_id: string
          p_request_id: string
          p_response_value?: string
          p_selected_option_keys?: string[]
          p_state: Json
        }
        Returns: Json
      }
      complete_finished_campaigns: { Args: never; Returns: number }
      confirm_qualification_booking: {
        Args: { p_external_booking_id: string; p_request_id: string }
        Returns: Json
      }
      conversation_health_findings: {
        Args: { p_since?: string }
        Returns: {
          conversation_id: string
          detail: string
          kind: string
          organization_id: string
          organization_name: string
        }[]
      }
      convert_trial_checkout_after_payment: {
        Args: { p_checkout_id: string }
        Returns: Json
      }
      count_whatsapp_messages: {
        Args: { p_from: string; p_organization_id: string; p_to: string }
        Returns: number
      }
      count_whatsapp_messages_for_subscriptions: {
        Args: never
        Returns: {
          organization_id: string
          whatsapp_messages_count: number
        }[]
      }
      create_invoice_for_billing_period: {
        Args: { p_period_id: string }
        Returns: string
      }
      cron_service_headers: {
        Args: { p_legacy_secret?: string }
        Returns: Json
      }
      current_organization_id: { Args: never; Returns: string }
      customer_openai_bot_key_required: {
        Args: { p_organization_id: string }
        Returns: boolean
      }
      database_capacity_status: { Args: never; Returns: Json }
      delete_organization_secret: {
        Args: { p_organization_id: string; p_secret_key: string }
        Returns: undefined
      }
      email_campaign_cfg_int: {
        Args: { p_config: Json; p_default: number; p_key: string }
        Returns: number
      }
      email_campaign_quota_split: {
        Args: {
          p_bookings: number
          p_campaign_used: number
          p_daily_cap: number
          p_emails_per_booking: number
          p_reserve_cfg: Json
        }
        Returns: Json
      }
      email_campaign_readiness: {
        Args: { p_organization_id: string }
        Returns: Json
      }
      enforce_admin_session_max_duration: {
        Args: { p_max_hours?: number }
        Returns: number
      }
      enforce_admin_session_max_duration_with_heartbeat: {
        Args: { p_max_hours?: number }
        Returns: number
      }
      enqueue_billing_dunning_events: {
        Args: { p_dry_run?: boolean; p_now?: string }
        Returns: Json
      }
      enqueue_lead_team_notice: {
        Args: {
          p_conversation_id: string
          p_detail?: string
          p_kind: string
          p_organization_id: string
          p_product_hint?: string
          p_project_id?: string
        }
        Returns: Json
      }
      enqueue_one_time_charge_reminders: {
        Args: { p_dry_run?: boolean; p_now?: string }
        Returns: Json
      }
      enqueue_usage_alerts: {
        Args: { p_dry_run?: boolean; p_now?: string }
        Returns: Json
      }
      expire_stale_approval_requests: { Args: never; Returns: number }
      expire_stale_bre_scrape_runs: { Args: never; Returns: number }
      expire_stale_payphone_intents: { Args: never; Returns: number }
      expire_stale_payphone_intents_with_heartbeat: {
        Args: never
        Returns: number
      }
      extend_trial_payment_grace: {
        Args: { p_organization_id: string; p_reason?: string }
        Returns: string
      }
      finish_campaign_advisor_route: {
        Args: { p_outcome?: string; p_recipient_id: string }
        Returns: undefined
      }
      followup_enrollment_context: {
        Args: { p_conversation_id: string; p_organization_id: string }
        Returns: {
          already_enrolled: boolean
          campaign_enabled: boolean
          channel_bot_enabled: boolean
          channel_kind: string
          delivery_available: boolean
          enabled_at: string
          grace_minutes: number
          has_step_1_message: boolean
          has_step_2_message: boolean
          last_incoming_at: string
          quiet_recent_minutes: number
          sent_keys: string[]
          step_1_delay_minutes: number
          step_2_delay_minutes: number
        }[]
      }
      get_contact_purge_profile: {
        Args: { p_chatwoot_contact_id: number; p_organization_id: string }
        Returns: Json
      }
      get_my_access_state: { Args: never; Returns: Json }
      get_my_internal_roles: { Args: never; Returns: string[] }
      get_my_mfa_status: {
        Args: never
        Returns: {
          created_at: string
          factor_id: string
          factor_type: string
          status: string
        }[]
      }
      get_organization_secret: {
        Args: { p_organization_id: string; p_secret_key: string }
        Returns: string
      }
      get_partner_network_secret: { Args: { p_key: string }; Returns: string }
      get_qualification_runtime_secret: { Args: never; Returns: string }
      handoff_cases: { Args: { p_organization_id: string }; Returns: Json }
      has_approved_initial_payment: {
        Args: { target_organization_id: string }
        Returns: boolean
      }
      has_organization_role: {
        Args: {
          allowed_roles: Database["public"]["Enums"]["app_role"][]
          target_organization_id: string
        }
        Returns: boolean
      }
      has_organization_secret: {
        Args: { p_organization_id: string; p_secret_key: string }
        Returns: boolean
      }
      increment_discount_redemption: {
        Args: { p_discount_id: string }
        Returns: undefined
      }
      is_member_of_chatwoot_account: {
        Args: { p_chatwoot_account_id: number }
        Returns: boolean
      }
      is_organization_member: {
        Args: { target_organization_id: string }
        Returns: boolean
      }
      is_registered_auth_email: { Args: { p_email: string }; Returns: boolean }
      is_sensitive_log_key: { Args: { p_key: string }; Returns: boolean }
      is_valid_ec_ruc: { Args: { p_ruc: string }; Returns: boolean }
      is_valid_tax_id: {
        Args: { p_country?: string; p_tax_id: string }
        Returns: boolean
      }
      issue_one_time_charge: {
        Args: {
          p_created_by?: string
          p_installment_number: number
          p_kind?: string
          p_note?: string
          p_organization_id: string
          p_source_checkout_intent_id?: string
          p_subtotal_usd: number
          p_tax_usd: number
        }
        Returns: Json
      }
      lead_acting_for_member: {
        Args: { p_organization_id: string }
        Returns: string
      }
      lead_ad_attribution_list: {
        Args: { p_organization_id: string }
        Returns: {
          ad_id: string
          campaign_id: string
          campaign_name: string
          channel: string
          conversation_id: string
          first_seen_at: string
          name_source: string
        }[]
      }
      lead_ad_campaign_outcomes: {
        Args: { p_from?: string; p_organization_id: string; p_to?: string }
        Returns: {
          appointments: number
          campaign_id: string
          campaign_name: string
          leads: number
          sales: number
        }[]
      }
      lead_advisor_attend_conversations: {
        Args: { p_organization_id: string; p_user_id: string }
        Returns: {
          assigned_at: string
          conversation_id: string
          product_value: string
        }[]
      }
      lead_assignment_advisors: {
        Args: { p_organization_id: string }
        Returns: {
          display_name: string
          open_leads: number
          user_id: string
        }[]
      }
      lead_assignment_effective_origin: {
        Args: { p_assigned_by: string; p_origin: string }
        Returns: string
      }
      lead_attend_sees_everything: {
        Args: { p_organization_id: string }
        Returns: boolean
      }
      lead_card: {
        Args: { p_conversation_id: string; p_organization_id: string }
        Returns: Json
      }
      lead_history: {
        Args: {
          p_from?: string
          p_limit?: number
          p_organization_id: string
          p_to?: string
        }
        Returns: {
          amount: number
          contact: string
          conversation_id: string
          credited_user_id: string
          credited_user_name: string
          entry_id: string
          event_date: string
          event_time: string
          exit_label: string
          lead_name: string
          origin: string
          outcome: string
          outcome_at: string
          product: string
        }[]
      }
      lead_import_merge_candidates: {
        Args: {
          p_emails?: string[]
          p_organization_id: string
          p_phone_tails?: string[]
        }
        Returns: {
          cedula: string
          contact_id: number
          conversation_id: number
          email: string
          history_open: boolean
          last_interaction: string
          owner_user_id: string
          phone: string
          summary: string
        }[]
      }
      lead_import_retire_synthetic: {
        Args: {
          p_organization_id: string
          p_real_conversation_id: number
          p_synthetic_conversation_id: number
        }
        Returns: boolean
      }
      lead_notice_context: {
        Args: {
          p_advisor_user_id: string
          p_conversation_ids: string[]
          p_organization_id: string
        }
        Returns: Json
      }
      lead_previous_lead: {
        Args: { p_conversation_id: string; p_organization_id: string }
        Returns: {
          closed_at: string
          exit_label: string
          previous_conversation_id: string
        }[]
      }
      lead_redistribution_preview: {
        Args: { p_organization_id: string; p_user_id: string }
        Returns: Json
      }
      lead_workflow_assign: {
        Args: {
          p_assigned_by?: string
          p_conversation_id: string
          p_organization_id: string
          p_user_id: string
        }
        Returns: Json
      }
      lead_workflow_assign_auto: {
        Args: {
          p_conversation_id: string
          p_organization_id: string
          p_product_value?: string
        }
        Returns: string
      }
      lead_workflow_enroll_followup: {
        Args: {
          p_channel_kind?: string
          p_conversation_id: string
          p_eligibility?: Json
          p_enrolled_by?: string
          p_exit_label: string
          p_expires_at?: string
          p_last_incoming_at?: string
          p_on_behalf_of_user_id?: string
          p_organization_id: string
          p_owner_user_id?: string
        }
        Returns: string
      }
      lead_workflow_match_candidates: {
        Args: {
          p_emails?: string[]
          p_organization_id: string
          p_phone_tails?: string[]
        }
        Returns: {
          contact_id: number
          conversation_id: number
          email: string
          labels: string[]
          phone: string
        }[]
      }
      lead_workflow_open_history: {
        Args: {
          p_actor_user_id?: string
          p_amount?: number
          p_contact_id?: number
          p_conversation_id: string
          p_event_date?: string
          p_event_time?: string
          p_exit_label: string
          p_mirror_synced?: boolean
          p_on_behalf_of_user_id?: string
          p_organization_id: string
          p_origin: string
          p_owner_user_id?: string
        }
        Returns: string
      }
      lead_workflow_release_handoff: {
        Args: { p_conversation_id: string; p_organization_id: string }
        Returns: number
      }
      lead_workflow_return_history: {
        Args: {
          p_conversation_id: string
          p_organization_id: string
          p_returned_by?: string
        }
        Returns: Json
      }
      lead_workflow_safe_date: { Args: { p_value: string }; Returns: string }
      leads_to_attend: {
        Args: { p_days?: number; p_limit?: number; p_organization_id: string }
        Returns: {
          appointment_date: string
          appointment_time: string
          assigned_by: string
          assigned_user_id: string
          assigned_user_name: string
          channel_type: string
          contact: string
          conversation_id: string
          last_human_reply_at: string
          last_incoming_at: string
          lead_name: string
          missing_fields: string[]
          priority: number
          product: string
          reason: string
          unread_count: number
          waiting_since: string
        }[]
      }
      list_internal_staff_mfa_status: {
        Args: never
        Returns: {
          has_verified_mfa: boolean
          user_id: string
          verified_factor_count: number
        }[]
      }
      list_my_sessions: {
        Args: never
        Returns: {
          aal: string
          created_at: string
          id: string
          ip: string
          not_after: string
          updated_at: string
          user_agent: string
        }[]
      }
      list_trial_cleanup_candidates: {
        Args: never
        Returns: {
          email_fingerprint: string
          organization_id: string
          reason: string
        }[]
      }
      mark_cron_heartbeat_alerted: {
        Args: { p_job_name: string }
        Returns: undefined
      }
      mark_lead_read: {
        Args: {
          p_conversation_id: number
          p_organization_id: string
          p_read_up_to?: string
        }
        Returns: string
      }
      mark_trial_activation_requested: {
        Args: { p_organization_id: string }
        Returns: Json
      }
      mark_trial_cleanup_pending: {
        Args: { p_organization_id: string; p_reason: string }
        Returns: boolean
      }
      n8n_alert_targets: {
        Args: never
        Returns: {
          configured: boolean
          emails: string
          whatsapp_numbers: string[]
        }[]
      }
      n8n_error_record_test_chatwoot_probe: {
        Args: {
          p_body: string
          p_error?: string
          p_host: string
          p_status: number
        }
        Returns: boolean
      }
      n8n_error_test_chatwoot_host: {
        Args: { p_request_url: string }
        Returns: string
      }
      next_lead_payment_short_reference: { Args: never; Returns: number }
      open_qualification_request: {
        Args: {
          p_conversation_id: string
          p_new_request?: boolean
          p_organization_id: string
          p_project_id: string
        }
        Returns: Json
      }
      organization_catalog_products: {
        Args: { p_organization_id: string }
        Returns: {
          category: string
          product: string
          source: string
        }[]
      }
      organization_chatwoot_available: {
        Args: { p_organization_id: string }
        Returns: boolean
      }
      organization_has_operational_access: {
        Args: { p_organization_id: string }
        Returns: boolean
      }
      organization_id_for_chatwoot_account: {
        Args: { p_chatwoot_account_id: number }
        Returns: string
      }
      organization_member_identity_history: {
        Args: { p_organization_id: string }
        Returns: {
          display_name: string
          email: string
          user_id: string
          valid_from: string
          valid_to: string
        }[]
      }
      organization_member_names: {
        Args: { p_organization_id: string }
        Returns: {
          display_name: string
          email: string
          group_id: string
          group_name: string
          role: string
          status: string
          user_id: string
        }[]
      }
      organization_owner_email: {
        Args: { p_organization_id: string }
        Returns: string
      }
      organization_plan_tier: {
        Args: { p_organization_id: string }
        Returns: string
      }
      organization_secrets_integrity_problems: {
        Args: never
        Returns: {
          kind: string
          organization_id: string
          secret_key: string
          vault_name: string
        }[]
      }
      organization_was_on_trial_at: {
        Args: { p_at: string; p_organization_id: string }
        Returns: boolean
      }
      partner_referrals_pending_third_period_flag: {
        Args: never
        Returns: {
          billing_period_id: string
          organization_id: string
          period_start: string
          referral_id: string
        }[]
      }
      pause_email_sending: {
        Args: {
          p_blocked_until: string
          p_error?: string
          p_organization_id: string
          p_reason: string
        }
        Returns: number
      }
      pending_qualified_sql_objections: {
        Args: never
        Returns: {
          conversation_id: number
          created_at: string
          id: string
          lead_name: string
          organization_id: string
          organization_name: string
          qualified_at: string
          qualified_lead_id: number
          reason: string
          rule_source: string
          support_ticket_id: string
          ticket_number: string
        }[]
      }
      preview_contact_purge: {
        Args: { p_chatwoot_contact_id: number; p_organization_id: string }
        Returns: Json
      }
      purge_contact_data: {
        Args: {
          p_chatwoot_contact_id: number
          p_organization_id: string
          p_requested_by: string
        }
        Returns: Json
      }
      purge_lead_rows: {
        Args: {
          p_contact_ids: number[]
          p_conversation_ids: number[]
          p_organization_id: string
        }
        Returns: Json
      }
      purge_organization_data: {
        Args: { p_organization_id: string }
        Returns: Json
      }
      purge_organization_data_legacy_20260820: {
        Args: { p_organization_id: string }
        Returns: Json
      }
      purge_orphan_lead_data: {
        Args: {
          p_contact_ids: number[]
          p_conversation_ids: number[]
          p_organization_id: string
        }
        Returns: Json
      }
      qualification_field_condition_matches: {
        Args: { p_field: Json; p_state: Json }
        Returns: boolean
      }
      qualification_missing_fields: {
        Args: { p_request_id: string }
        Returns: string[]
      }
      qualification_question_dropoff: {
        Args: { p_days?: number; p_organization_id: string }
        Returns: {
          handed_off: number
          node_key: string
          question: string
          reached: number
          stuck: number
        }[]
      }
      qualification_question_dropoff_leads: {
        Args: {
          p_bucket: string
          p_days?: number
          p_limit?: number
          p_node_key: string
          p_organization_id: string
        }
        Returns: {
          contact: string
          conversation_id: string
          last_activity_at: string
          lead_name: string
          status: string
        }[]
      }
      qualification_sql_case_open: {
        Args: {
          p_at: string
          p_contact_id: number
          p_conversation_ids: string[]
          p_organization_id: string
          p_project_id: string
          p_since: string
        }
        Returns: boolean
      }
      qualification_sql_rule: {
        Args: { p_exit: Json; p_has_datum: boolean }
        Returns: string
      }
      qualified_leads_evidence: {
        Args: { p_from: string; p_organization_id: string; p_to: string }
        Returns: {
          agency: string
          answer_text: string
          appointment_date: string
          appointment_id: string
          appointment_status: string
          appointment_time: string
          appointment_timezone: string
          billed: boolean
          conversation_id: number
          decision: string
          destination: string
          highlight_message_ids: Json
          label_timeline: Json
          lead_name: string
          lead_sequence: number
          legacy_reason: string
          message_at: string
          message_content: string
          objection_at: string
          objection_note: string
          objection_reason: string
          objection_status: string
          product: string
          qualified_at: string
          qualified_lead_id: number
          question_text: string
          related_appointment_id: string
          rule_code: string
          rule_source: string
          sql_event_id: string
        }[]
      }
      qualified_leads_rule_breakdown: {
        Args: { p_from: string; p_organization_id: string; p_to: string }
        Returns: {
          lead_count: number
          rule_source: string
        }[]
      }
      qualified_sql_v3_effective_at: { Args: never; Returns: string }
      queue_expired_lead_files: { Args: never; Returns: number }
      reconcile_campaign_replies: {
        Args: { p_limit?: number }
        Returns: number
      }
      record_chatwoot_test_instance_probe: {
        Args: { p_error?: string; p_host: string; p_reachable: boolean }
        Returns: undefined
      }
      record_cron_heartbeat: {
        // PARCHE A MANO — CONSERVAR AL REGENERAR (lo aplica scripts/gen-database-types.mjs):
        // p_error/p_result tienen `default null` y _shared/cron-heartbeat.ts los pasa como null.
        Args: {
          p_error?: string | null
          p_expected_interval_minutes: number
          p_job_name: string
          p_result?: Json | null
          p_success: boolean
        }
        Returns: undefined
      }
      record_lead_ad_attribution: {
        Args: {
          p_ad_id: string
          p_campaign_id: string
          p_campaign_name: string
          p_channel: string
          p_conversation_id: number
          p_name_source: string
          p_organization_id: string
        }
        Returns: boolean
      }
      record_qualification_field_turn: {
        Args: {
          p_field_key: string
          p_message_id: string
          p_request_id: string
          p_source?: string
          p_value: Json
        }
        Returns: Json
      }
      redact_sensitive_jsonb: {
        Args: { p_sensitive?: boolean; p_value: Json }
        Returns: Json
      }
      redact_sensitive_text: { Args: { p_text: string }; Returns: string }
      refresh_open_qualification_lead_fields: {
        Args: { p_project_id: string; p_prompt_version_id: string }
        Returns: number
      }
      register_payment_proof: {
        // PARCHE A MANO — CONSERVAR AL REGENERAR ESTE ARCHIVO.
        //
        // `supabase gen types` NO modela la nulabilidad de los ARGUMENTOS de una
        // función: deduce required/optional del DEFAULT de la firma SQL y nunca
        // emite `| null`. Pero estos parámetros aceptan NULL de verdad
        // (register_payment_proof se llama con checkout_intent_id nulo en el
        // cobro recurrente, ver 20260812130000), y billing-email-webhook y
        // payments-onboarding-api los pasan como null.
        //
        // Sin estos `| null` esas dos funciones vuelven a fallar el chequeo de
        // tipos (18 errores) y el ratchet cae de 19/19 a 17/19.
        // Lo aplica scripts/gen-database-types.mjs y lo vigila
        // tests/features/databaseTypesRpcNullability.test.mjs.
        Args: {
          p_amount_declared_usd?: number | null
          p_checkout_intent_id: string | null
          p_comment?: string | null
          p_content_type: string
          p_file_size_bytes: number
          p_metadata?: Json
          p_organization_id: string | null
          p_original_file_name: string
          p_payment_intent_id: string
          p_source_bank?: string | null
          p_status?: string
          p_storage_path: string
          p_transfer_date?: string | null
          p_transfer_reference?: string | null
        }
        Returns: string
      }
      register_qualification_sql: {
        Args: { p_request_id: string }
        Returns: Json
      }
      release_campaign_recipient: {
        Args: {
          p_error?: string
          p_provider_message_id?: string
          p_recipient_id: string
          p_rendered_text?: string
          p_skip_reason?: string
          p_status: string
        }
        Returns: undefined
      }
      release_followup_claim: {
        Args: { p_followup_id: string; p_reason?: string; p_status: string }
        Returns: undefined
      }
      release_lead_payment_claim: {
        Args: {
          p_lead_payment_intent_id: string
          p_outcome: string
          p_step_key: string
        }
        Returns: undefined
      }
      remove_discount_from_organization: {
        Args: { p_organization_id: string }
        Returns: Json
      }
      replace_group_member: {
        Args: {
          p_actor_user_id: string
          p_new_user_id: string
          p_old_user_id: string
          p_organization_id: string
        }
        Returns: Json
      }
      resolve_chatwoot_webhook_integration: {
        Args: { p_chatwoot_account_id: number; p_webhook_route_token: string }
        Returns: {
          chatwoot_account_id: number
          chatwoot_base_url: string
          integration_id: string
          organization_id: string
        }[]
      }
      resolve_qualified_sql_objection: {
        Args: {
          p_accept: boolean
          p_actor_user_id: string
          p_note: string
          p_objection_id: string
        }
        Returns: {
          appointment_id: string | null
          chatwoot_conversation_id: number
          created_at: string
          created_by: string | null
          id: string
          organization_id: string
          qualified_at: string
          qualified_lead_id: number
          reason: string
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          rule_source: string
          sql_event_id: string | null
          status: string
          support_ticket_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "qualified_sql_objections"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      review_lead_request_file: {
        Args: { p_checksum_sha256: string; p_file_id: string; p_status: string }
        Returns: Json
      }
      revoke_my_session: { Args: { p_session_id: string }; Returns: boolean }
      run_log_retention: { Args: { p_dry_run?: boolean }; Returns: Json }
      run_qualified_leads_metering: { Args: never; Returns: number }
      run_qualified_leads_metering_with_heartbeat: {
        Args: never
        Returns: number
      }
      schedule_provider_status_cron: { Args: never; Returns: number }
      search_human_appointments: {
        Args: { p_limit?: number; p_organization_id: string; p_query: string }
        Returns: {
          closed_at: string
          contact: string
          conversation_id: string
          event_date: string
          event_time: string
          lead_name: string
          owner_name: string
          owner_user_id: string
          product: string
        }[]
      }
      send_lead_to_history: {
        Args: { p_conversation_id: string; p_organization_id: string }
        Returns: Json
      }
      service_hours_open_at: {
        Args: { p_at?: string; p_project_id: string }
        Returns: boolean
      }
      set_member_display_name_as: {
        Args: {
          p_changed_by: string
          p_display_name: string
          p_user_id: string
        }
        Returns: string
      }
      set_my_display_name: { Args: { p_display_name: string }; Returns: string }
      set_my_lead_availability: {
        Args: { p_available: boolean; p_organization_id: string }
        Returns: Json
      }
      set_organization_secret: {
        Args: {
          p_organization_id: string
          p_secret_key: string
          p_secret_value: string
        }
        Returns: undefined
      }
      skip_qualification_early_field: {
        Args: {
          p_field_key: string
          p_message_id: string
          p_request_id: string
        }
        Returns: Json
      }
      skip_qualification_lead_field: {
        Args: {
          p_field_key: string
          p_message_id: string
          p_request_id: string
        }
        Returns: Json
      }
      slugify: { Args: { value: string }; Returns: string }
      start_conversation_template_send: {
        Args: {
          p_contact_id: number
          p_conversation_id: number
          p_display_name: string
          p_organization_id: string
          p_phone_e164: string
          p_request_id: string
          p_template_id: string
          p_user_id: string
          p_values: Json
        }
        Returns: Json
      }
      start_organization_trial: {
        Args: { p_organization_id: string }
        Returns: Json
      }
      submit_qualified_sql_objection: {
        Args: {
          p_organization_id: string
          p_qualified_lead_id: number
          p_reason: string
        }
        Returns: {
          appointment_id: string | null
          chatwoot_conversation_id: number
          created_at: string
          created_by: string | null
          id: string
          organization_id: string
          qualified_at: string
          qualified_lead_id: number
          reason: string
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          rule_source: string
          sql_event_id: string | null
          status: string
          support_ticket_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "qualified_sql_objections"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      submit_trial_payment_for_review: {
        Args: { p_checkout_id: string; p_payment_intent_id: string }
        Returns: boolean
      }
      suspend_overdue_subscriptions: { Args: never; Returns: number }
      suspend_overdue_subscriptions_with_heartbeat: {
        Args: never
        Returns: number
      }
      team_lead_performance: {
        Args: { p_from: string; p_organization_id: string; p_to: string }
        Returns: {
          actions: number
          answered: number
          appointments: number
          assigned: number
          avg_response_seconds: number
          member_name: string
          member_role: string
          member_status: string
          response_samples: number
          sales: number
          scope: string
          unanswered: number
          user_id: string
        }[]
      }
      transfer_lead_assignments: {
        Args: {
          p_from_user_id: string
          p_organization_id: string
          p_to_user_id?: string
        }
        Returns: number
      }
      trial_registration_ip_quota: { Args: { p_ip: string }; Returns: Json }
      void_one_time_charge: {
        Args: { p_charge_id: string; p_reason: string; p_voided_by?: string }
        Returns: Json
      }
      whatsapp_message_price: {
        Args: { p_category: string; p_phone: string }
        Returns: {
          category: string
          country_code: string
          price_id: string
          price_usd: number
        }[]
      }
      whatsapp_pricing_country_for_phone: {
        Args: { p_phone: string }
        Returns: string
      }
    }
    Enums: {
      app_role:
        | "platform_admin"
        | "company_owner"
        | "company_admin"
        | "project_admin"
        | "marketing"
        | "operator"
        | "viewer"
      partner_contact_decision: "approved" | "rejected"
      partner_reward_status:
        | "linked"
        | "flagged"
        | "pending_payment"
        | "paid"
        | "rejected"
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
  bre: {
    Enums: {},
  },
  cw: {
    Enums: {},
  },
  public: {
    Enums: {
      app_role: [
        "platform_admin",
        "company_owner",
        "company_admin",
        "project_admin",
        "marketing",
        "operator",
        "viewer",
      ],
      partner_contact_decision: ["approved", "rejected"],
      partner_reward_status: [
        "linked",
        "flagged",
        "pending_payment",
        "paid",
        "rejected",
      ],
    },
  },
} as const
