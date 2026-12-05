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
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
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
      access_requests: {
        Row: {
          approval_claim_token: string | null
          auth_user_id: string
          created_at: string
          created_audited_at: string | null
          decision_building_ids: string[]
          decision_role: string | null
          decision_tenant_id: string | null
          email: string
          full_name: string | null
          id: string
          provider: string
          rejection_reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approval_claim_token?: string | null
          auth_user_id: string
          created_at?: string
          created_audited_at?: string | null
          decision_building_ids?: string[]
          decision_role?: string | null
          decision_tenant_id?: string | null
          email: string
          full_name?: string | null
          id?: string
          provider?: string
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          approval_claim_token?: string | null
          auth_user_id?: string
          created_at?: string
          created_audited_at?: string | null
          decision_building_ids?: string[]
          decision_role?: string | null
          decision_tenant_id?: string | null
          email?: string
          full_name?: string | null
          id?: string
          provider?: string
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "access_requests_decision_tenant_id_fkey"
            columns: ["decision_tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_action_plans: {
        Row: {
          action_type: string
          building_id: string | null
          confirmed_at: string | null
          conversation_id: string
          created_at: string
          error: Json | null
          executed_at: string | null
          execution_lease_until: string | null
          expires_at: string
          id: string
          idempotency_key: string
          normalized_payload: NonNullable<Json>
          payload_hash: string
          preview: NonNullable<Json>
          resource_versions: NonNullable<Json>
          result: Json | null
          status: string
          summary: string
          title: string
          updated_at: string
          user_id: string
          warnings: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          action_type: string
          building_id?: string | null
          confirmed_at?: string | null
          conversation_id: string
          created_at?: string
          error?: Json | null
          executed_at?: string | null
          execution_lease_until?: string | null
          expires_at?: string
          id?: string
          idempotency_key?: string
          normalized_payload: NonNullable<Json>
          payload_hash: string
          preview?: NonNullable<Json>
          resource_versions?: NonNullable<Json>
          result?: Json | null
          status?: string
          summary: string
          title: string
          updated_at?: string
          user_id: string
          warnings?: NonNullable<Json>
        }
        Update: {
          action_type?: string
          building_id?: string | null
          confirmed_at?: string | null
          conversation_id?: string
          created_at?: string
          error?: Json | null
          executed_at?: string | null
          execution_lease_until?: string | null
          expires_at?: string
          id?: string
          idempotency_key?: string
          normalized_payload?: NonNullable<Json>
          payload_hash?: string
          preview?: NonNullable<Json>
          resource_versions?: NonNullable<Json>
          result?: Json | null
          status?: string
          summary?: string
          title?: string
          updated_at?: string
          user_id?: string
          warnings?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "ai_action_plans_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_action_plans_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_conversations: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          status: string
          title: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at?: string
          id?: string
          status?: string
          title?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          status?: string
          title?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ai_global_daily_quotas: {
        Row: {
          bucket_day: string
          provider: string
          request_count: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bucket_day: string
          provider: string
          request_count?: number
          updated_at?: string
        }
        Update: {
          bucket_day?: string
          provider?: string
          request_count?: number
          updated_at?: string
        }
        Relationships: []
      }
      ai_messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string
          id: string
          metadata: NonNullable<Json>
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          conversation_id: string
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          role: string
          user_id: string
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_provider_circuits: {
        Row: {
          consecutive_failures: number
          opened_at: string | null
          probe_lease_until: string | null
          provider: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          consecutive_failures?: number
          opened_at?: string | null
          probe_lease_until?: string | null
          provider: string
          updated_at?: string
        }
        Update: {
          consecutive_failures?: number
          opened_at?: string | null
          probe_lease_until?: string | null
          provider?: string
          updated_at?: string
        }
        Relationships: []
      }
      ai_rate_limit_buckets: {
        Row: {
          expires_at: string
          request_count: number
          scope: string
          subject_hash: string
          window_started: string
        }
        ComputedFields: never
        Insert: {
          expires_at: string
          request_count?: number
          scope: string
          subject_hash: string
          window_started: string
        }
        Update: {
          expires_at?: string
          request_count?: number
          scope?: string
          subject_hash?: string
          window_started?: string
        }
        Relationships: []
      }
      audit_events: {
        Row: {
          action: string
          actor_id: string | null
          after_data: Json | null
          before_data: Json | null
          building_code_snapshot: string | null
          building_id: string | null
          building_name_snapshot: string | null
          correlation_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string
          id: string
          metadata: NonNullable<Json>
          operation_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          after_data?: Json | null
          before_data?: Json | null
          building_code_snapshot?: string | null
          building_id?: string | null
          building_name_snapshot?: string | null
          correlation_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type: string
          id?: string
          metadata?: NonNullable<Json>
          operation_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          after_data?: Json | null
          before_data?: Json | null
          building_code_snapshot?: string | null
          building_id?: string | null
          building_name_snapshot?: string | null
          correlation_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: string
          metadata?: NonNullable<Json>
          operation_id?: string | null
        }
        Relationships: []
      }
      audit_operations: {
        Row: {
          action: string
          actor_id: string | null
          attempt_count: number
          audit_event_id: string | null
          building_id: string | null
          completed_at: string | null
          created_at: string
          entity_id: string | null
          entity_type: string
          id: string
          idempotency_key: string
          intent_data: NonNullable<Json>
          last_error_code: string | null
          lease_owner: string | null
          lease_until: string | null
          outcome_data: Json | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          attempt_count?: number
          audit_event_id?: string | null
          building_id?: string | null
          completed_at?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type: string
          id?: string
          idempotency_key: string
          intent_data?: NonNullable<Json>
          last_error_code?: string | null
          lease_owner?: string | null
          lease_until?: string | null
          outcome_data?: Json | null
          status?: string
          updated_at?: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          attempt_count?: number
          audit_event_id?: string | null
          building_id?: string | null
          completed_at?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: string
          idempotency_key?: string
          intent_data?: NonNullable<Json>
          last_error_code?: string | null
          lease_owner?: string | null
          lease_until?: string | null
          outcome_data?: Json | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_operations_audit_event_id_fkey"
            columns: ["audit_event_id"]
            isOneToOne: false
            referencedRelation: "audit_events"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_audit_events: {
        Row: {
          action: string
          actor_id: string | null
          after_data: Json | null
          before_data: Json | null
          billing_period_id: string | null
          building_id: string | null
          correlation_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string
          id: string
          metadata: NonNullable<Json>
          operation_id: string | null
          period_month: number | null
          period_year: number | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          after_data?: Json | null
          before_data?: Json | null
          billing_period_id?: string | null
          building_id?: string | null
          correlation_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type: string
          id?: string
          metadata?: NonNullable<Json>
          operation_id?: string | null
          period_month?: number | null
          period_year?: number | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          after_data?: Json | null
          before_data?: Json | null
          billing_period_id?: string | null
          building_id?: string | null
          correlation_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: string
          metadata?: NonNullable<Json>
          operation_id?: string | null
          period_month?: number | null
          period_year?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "billing_audit_events_billing_period_id_fkey"
            columns: ["billing_period_id"]
            isOneToOne: false
            referencedRelation: "billing_periods"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_incidental_charges: {
        Row: {
          amount: number
          billing_period_id: string
          contract_id: string
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          id: string
          label: string
          note: string | null
          operation_id: string
          room_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          billing_period_id: string
          contract_id: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          label: string
          note?: string | null
          operation_id: string
          room_id: string
          updated_at?: string
        }
        Update: {
          amount?: number
          billing_period_id?: string
          contract_id?: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          label?: string
          note?: string | null
          operation_id?: string
          room_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_incidental_charges_billing_period_id_fkey"
            columns: ["billing_period_id"]
            isOneToOne: false
            referencedRelation: "billing_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_incidental_charges_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contract_browse_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_incidental_charges_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_incidental_charges_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_periods: {
        Row: {
          building_id: string
          closed_at: string | null
          created_at: string
          id: string
          issued_at: string | null
          opened_by: string | null
          period_month: number
          period_year: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          building_id: string
          closed_at?: string | null
          created_at?: string
          id?: string
          issued_at?: string | null
          opened_by?: string | null
          period_month: number
          period_year: number
          status?: string
          updated_at?: string
        }
        Update: {
          building_id?: string
          closed_at?: string | null
          created_at?: string
          id?: string
          issued_at?: string | null
          opened_by?: string | null
          period_month?: number
          period_year?: number
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_periods_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_utility_usages: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          billable_usage: number
          billing_period_id: string
          created_at: string
          created_by: string | null
          current_reading_id: string | null
          current_reading_value: number
          id: string
          meter_type: string
          new_meter_start_value: number | null
          note: string | null
          old_meter_final_value: number | null
          previous_reading_id: string | null
          previous_reading_value: number
          reason: string
          room_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          billable_usage: number
          billing_period_id: string
          created_at?: string
          created_by?: string | null
          current_reading_id?: string | null
          current_reading_value: number
          id?: string
          meter_type: string
          new_meter_start_value?: number | null
          note?: string | null
          old_meter_final_value?: number | null
          previous_reading_id?: string | null
          previous_reading_value: number
          reason?: string
          room_id: string
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          billable_usage?: number
          billing_period_id?: string
          created_at?: string
          created_by?: string | null
          current_reading_id?: string | null
          current_reading_value?: number
          id?: string
          meter_type?: string
          new_meter_start_value?: number | null
          note?: string | null
          old_meter_final_value?: number | null
          previous_reading_id?: string | null
          previous_reading_value?: number
          reason?: string
          room_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_utility_usages_billing_period_id_fkey"
            columns: ["billing_period_id"]
            isOneToOne: false
            referencedRelation: "billing_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_utility_usages_current_reading_id_fkey"
            columns: ["current_reading_id"]
            isOneToOne: false
            referencedRelation: "meter_readings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_utility_usages_previous_reading_id_fkey"
            columns: ["previous_reading_id"]
            isOneToOne: false
            referencedRelation: "meter_readings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_utility_usages_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      building_contract_profiles: {
        Row: {
          brand_name: string | null
          building_id: string
          copies_per_party: number
          created_at: string
          default_deposit_months: number | null
          default_term_months: number | null
          deposit_refund_days: number | null
          drilling_fee: number | null
          extra_occupant_fee: number | null
          fingerprint_reset_fee: number | null
          lessor_date_of_birth: string | null
          lessor_email: string | null
          lessor_full_name: string | null
          lessor_id_issued_date: string | null
          lessor_id_issued_place: string | null
          lessor_id_number: string | null
          lessor_permanent_address: string | null
          lessor_phone: string | null
          notice_days: number | null
          renewal_months: number | null
          signed_copies: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          brand_name?: string | null
          building_id: string
          copies_per_party?: number
          created_at?: string
          default_deposit_months?: number | null
          default_term_months?: number | null
          deposit_refund_days?: number | null
          drilling_fee?: number | null
          extra_occupant_fee?: number | null
          fingerprint_reset_fee?: number | null
          lessor_date_of_birth?: string | null
          lessor_email?: string | null
          lessor_full_name?: string | null
          lessor_id_issued_date?: string | null
          lessor_id_issued_place?: string | null
          lessor_id_number?: string | null
          lessor_permanent_address?: string | null
          lessor_phone?: string | null
          notice_days?: number | null
          renewal_months?: number | null
          signed_copies?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          brand_name?: string | null
          building_id?: string
          copies_per_party?: number
          created_at?: string
          default_deposit_months?: number | null
          default_term_months?: number | null
          deposit_refund_days?: number | null
          drilling_fee?: number | null
          extra_occupant_fee?: number | null
          fingerprint_reset_fee?: number | null
          lessor_date_of_birth?: string | null
          lessor_email?: string | null
          lessor_full_name?: string | null
          lessor_id_issued_date?: string | null
          lessor_id_issued_place?: string | null
          lessor_id_number?: string | null
          lessor_permanent_address?: string | null
          lessor_phone?: string | null
          notice_days?: number | null
          renewal_months?: number | null
          signed_copies?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "building_contract_profiles_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: true
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
        ]
      }
      building_expenses: {
        Row: {
          amount: number
          building_id: string
          category: string
          created_at: string
          created_by: string | null
          expense_date: string | null
          funded_by: string
          id: string
          note: string | null
          payee: string | null
          payment_method: string | null
          period_month: number
          period_year: number
          receipt_url: string | null
          updated_at: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          building_id: string
          category: string
          created_at?: string
          created_by?: string | null
          expense_date?: string | null
          funded_by?: string
          id?: string
          note?: string | null
          payee?: string | null
          payment_method?: string | null
          period_month: number
          period_year: number
          receipt_url?: string | null
          updated_at?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          amount?: number
          building_id?: string
          category?: string
          created_at?: string
          created_by?: string | null
          expense_date?: string | null
          funded_by?: string
          id?: string
          note?: string | null
          payee?: string | null
          payment_method?: string | null
          period_month?: number
          period_year?: number
          receipt_url?: string | null
          updated_at?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "building_expenses_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
        ]
      }
      building_fixed_costs: {
        Row: {
          amount: number
          building_id: string
          category: string
          created_at: string
          created_by: string | null
          effective_from_period_month: number
          effective_from_period_year: number
          effective_to_period_month: number | null
          effective_to_period_year: number | null
          id: string
          note: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          building_id: string
          category?: string
          created_at?: string
          created_by?: string | null
          effective_from_period_month: number
          effective_from_period_year: number
          effective_to_period_month?: number | null
          effective_to_period_year?: number | null
          id?: string
          note?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          building_id?: string
          category?: string
          created_at?: string
          created_by?: string | null
          effective_from_period_month?: number
          effective_from_period_year?: number
          effective_to_period_month?: number | null
          effective_to_period_year?: number | null
          id?: string
          note?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "building_fixed_costs_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
        ]
      }
      building_inventory_templates: {
        Row: {
          building_id: string
          condition: string
          created_at: string
          id: string
          name: string
          note: string | null
          quantity: number
          sort_order: number
          unit_value: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          building_id: string
          condition?: string
          created_at?: string
          id?: string
          name: string
          note?: string | null
          quantity?: number
          sort_order?: number
          unit_value?: number | null
          updated_at?: string
        }
        Update: {
          building_id?: string
          condition?: string
          created_at?: string
          id?: string
          name?: string
          note?: string | null
          quantity?: number
          sort_order?: number
          unit_value?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "building_inventory_templates_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
        ]
      }
      building_invoice_email_settings: {
        Row: {
          auto_send_enabled: boolean
          building_id: string
          created_at: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          auto_send_enabled?: boolean
          building_id: string
          created_at?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          auto_send_enabled?: boolean
          building_id?: string
          created_at?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "building_invoice_email_settings_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: true
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
        ]
      }
      building_invoice_profiles: {
        Row: {
          account_holder: string
          account_number: string
          bank_name: string
          building_id: string
          created_at: string
          legacy_backfilled_at: string | null
          logo_image_path: string | null
          qr_image_path: string
          transfer_content_template: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          account_holder: string
          account_number: string
          bank_name: string
          building_id: string
          created_at?: string
          legacy_backfilled_at?: string | null
          logo_image_path?: string | null
          qr_image_path: string
          transfer_content_template: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          account_holder?: string
          account_number?: string
          bank_name?: string
          building_id?: string
          created_at?: string
          legacy_backfilled_at?: string | null
          logo_image_path?: string | null
          qr_image_path?: string
          transfer_content_template?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "building_invoice_profiles_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: true
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
        ]
      }
      building_other_incomes: {
        Row: {
          allocation_target: string
          amount: number
          building_id: string
          created_at: string
          created_by: string
          id: string
          name: string
          note: string | null
          operation_id: string
          payer: string | null
          payment_method: string | null
          period_month: number
          period_year: number
          received_date: string
          transaction_reference: string | null
          updated_at: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        ComputedFields: never
        Insert: {
          allocation_target?: string
          amount: number
          building_id: string
          created_at?: string
          created_by: string
          id?: string
          name: string
          note?: string | null
          operation_id: string
          payer?: string | null
          payment_method?: string | null
          period_month: number
          period_year: number
          received_date: string
          transaction_reference?: string | null
          updated_at?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          allocation_target?: string
          amount?: number
          building_id?: string
          created_at?: string
          created_by?: string
          id?: string
          name?: string
          note?: string | null
          operation_id?: string
          payer?: string | null
          payment_method?: string | null
          period_month?: number
          period_year?: number
          received_date?: string
          transaction_reference?: string | null
          updated_at?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "building_other_incomes_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
        ]
      }
      building_profit_allocation_lines: {
        Row: {
          allocation_id: string
          amount: number
          building_id: string
          is_remainder_recipient: boolean
          ratio_bp: number
          shareholder_id: string
        }
        ComputedFields: never
        Insert: {
          allocation_id: string
          amount: number
          building_id: string
          is_remainder_recipient: boolean
          ratio_bp: number
          shareholder_id: string
        }
        Update: {
          allocation_id?: string
          amount?: number
          building_id?: string
          is_remainder_recipient?: boolean
          ratio_bp?: number
          shareholder_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "building_profit_allocation_line_building_id_shareholder_id_fkey"
            columns: ["building_id", "shareholder_id"]
            isOneToOne: false
            referencedRelation: "building_profit_shareholders"
            referencedColumns: ["building_id", "id"]
          },
          {
            foreignKeyName: "building_profit_allocation_lines_building_id_allocation_id_fkey"
            columns: ["building_id", "allocation_id"]
            isOneToOne: false
            referencedRelation: "building_profit_allocations"
            referencedColumns: ["building_id", "id"]
          },
        ]
      }
      building_profit_allocations: {
        Row: {
          basis: NonNullable<Json>
          building_id: string
          created_at: string
          created_by: string
          distributable: number
          id: string
          operation_id: string
          period_month: number
          period_year: number
          plan_id: string
          profit_basis: number
          report_closed_at: string
          reserve_accrual: number
          supersede_reason: string | null
          superseded_at: string | null
          superseded_by: string | null
        }
        ComputedFields: never
        Insert: {
          basis?: NonNullable<Json>
          building_id: string
          created_at?: string
          created_by: string
          distributable: number
          id?: string
          operation_id: string
          period_month: number
          period_year: number
          plan_id: string
          profit_basis: number
          report_closed_at: string
          reserve_accrual: number
          supersede_reason?: string | null
          superseded_at?: string | null
          superseded_by?: string | null
        }
        Update: {
          basis?: NonNullable<Json>
          building_id?: string
          created_at?: string
          created_by?: string
          distributable?: number
          id?: string
          operation_id?: string
          period_month?: number
          period_year?: number
          plan_id?: string
          profit_basis?: number
          report_closed_at?: string
          reserve_accrual?: number
          supersede_reason?: string | null
          superseded_at?: string | null
          superseded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "building_profit_allocations_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "building_profit_allocations_building_id_plan_id_fkey"
            columns: ["building_id", "plan_id"]
            isOneToOne: false
            referencedRelation: "building_profit_share_plans"
            referencedColumns: ["building_id", "id"]
          },
        ]
      }
      building_profit_distributions: {
        Row: {
          amount: number
          building_id: string
          created_at: string
          created_by: string
          id: string
          method: string | null
          note: string | null
          operation_id: string
          paid_date: string
          period_month: number
          period_year: number
          reference: string | null
          shareholder_id: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          building_id: string
          created_at?: string
          created_by: string
          id?: string
          method?: string | null
          note?: string | null
          operation_id: string
          paid_date: string
          period_month: number
          period_year: number
          reference?: string | null
          shareholder_id: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          amount?: number
          building_id?: string
          created_at?: string
          created_by?: string
          id?: string
          method?: string | null
          note?: string | null
          operation_id?: string
          paid_date?: string
          period_month?: number
          period_year?: number
          reference?: string | null
          shareholder_id?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "building_profit_distributions_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "building_profit_distributions_building_id_shareholder_id_fkey"
            columns: ["building_id", "shareholder_id"]
            isOneToOne: false
            referencedRelation: "building_profit_shareholders"
            referencedColumns: ["building_id", "id"]
          },
        ]
      }
      building_profit_share_plan_lines: {
        Row: {
          building_id: string
          is_remainder_recipient: boolean
          plan_id: string
          position: number
          ratio_bp: number
          shareholder_id: string
        }
        ComputedFields: never
        Insert: {
          building_id: string
          is_remainder_recipient?: boolean
          plan_id: string
          position: number
          ratio_bp: number
          shareholder_id: string
        }
        Update: {
          building_id?: string
          is_remainder_recipient?: boolean
          plan_id?: string
          position?: number
          ratio_bp?: number
          shareholder_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "building_profit_share_plan_line_building_id_shareholder_id_fkey"
            columns: ["building_id", "shareholder_id"]
            isOneToOne: false
            referencedRelation: "building_profit_shareholders"
            referencedColumns: ["building_id", "id"]
          },
          {
            foreignKeyName: "building_profit_share_plan_lines_building_id_plan_id_fkey"
            columns: ["building_id", "plan_id"]
            isOneToOne: false
            referencedRelation: "building_profit_share_plans"
            referencedColumns: ["building_id", "id"]
          },
        ]
      }
      building_profit_share_plans: {
        Row: {
          building_id: string
          created_at: string
          created_by: string
          effective_month: number
          effective_year: number
          id: string
          note: string | null
          operation_id: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        ComputedFields: never
        Insert: {
          building_id: string
          created_at?: string
          created_by: string
          effective_month: number
          effective_year: number
          id?: string
          note?: string | null
          operation_id: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          building_id?: string
          created_at?: string
          created_by?: string
          effective_month?: number
          effective_year?: number
          id?: string
          note?: string | null
          operation_id?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "building_profit_share_plans_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
        ]
      }
      building_profit_shareholders: {
        Row: {
          archived_at: string | null
          building_id: string
          created_at: string
          created_by: string
          display_name: string
          id: string
          note: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          building_id: string
          created_at?: string
          created_by: string
          display_name: string
          id?: string
          note?: string | null
          user_id?: string | null
        }
        Update: {
          archived_at?: string | null
          building_id?: string
          created_at?: string
          created_by?: string
          display_name?: string
          id?: string
          note?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "building_profit_shareholders_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
        ]
      }
      building_reserve_fund_rates: {
        Row: {
          building_id: string
          created_at: string
          created_by: string | null
          effective_from_period_month: number
          effective_from_period_year: number
          effective_to_period_month: number | null
          effective_to_period_year: number | null
          id: string
          reserve_rate_percent: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          building_id: string
          created_at?: string
          created_by?: string | null
          effective_from_period_month: number
          effective_from_period_year: number
          effective_to_period_month?: number | null
          effective_to_period_year?: number | null
          id?: string
          reserve_rate_percent: number
          updated_at?: string
        }
        Update: {
          building_id?: string
          created_at?: string
          created_by?: string | null
          effective_from_period_month?: number
          effective_from_period_year?: number
          effective_to_period_month?: number | null
          effective_to_period_year?: number | null
          id?: string
          reserve_rate_percent?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "building_reserve_fund_rates_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
        ]
      }
      building_services: {
        Row: {
          building_id: string
          catalog_id: string
          created_at: string | null
          default_amount: number
          id: string
          is_active: boolean
          pricing_type: string | null
          sort_order: number
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          building_id: string
          catalog_id: string
          created_at?: string | null
          default_amount?: number
          id?: string
          is_active?: boolean
          pricing_type?: string | null
          sort_order?: number
          updated_at?: string | null
        }
        Update: {
          building_id?: string
          catalog_id?: string
          created_at?: string | null
          default_amount?: number
          id?: string
          is_active?: boolean
          pricing_type?: string | null
          sort_order?: number
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "building_services_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "building_services_catalog_id_fkey"
            columns: ["catalog_id"]
            isOneToOne: false
            referencedRelation: "service_catalog"
            referencedColumns: ["id"]
          },
        ]
      }
      building_tenant_notification_settings: {
        Row: {
          building_id: string
          created_at: string
          invoice_notifications_enabled: boolean
          push_enabled: boolean
          push_enabled_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          building_id: string
          created_at?: string
          invoice_notifications_enabled?: boolean
          push_enabled?: boolean
          push_enabled_at?: string | null
          updated_at?: string
        }
        Update: {
          building_id?: string
          created_at?: string
          invoice_notifications_enabled?: boolean
          push_enabled?: boolean
          push_enabled_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "building_tenant_notification_settings_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: true
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
        ]
      }
      buildings: {
        Row: {
          address: string
          billing_generation_day: number | null
          code: string
          created_at: string
          created_by: string | null
          default_electricity_rate: number | null
          default_water_rate: number | null
          description: string | null
          electricity_pricing_type: string
          grace_period_days: number
          id: string
          is_hidden: boolean
          is_qa: boolean
          meter_reading_day: number | null
          name: string
          operational_start_month: number | null
          operational_start_year: number | null
          owner_email: string | null
          owner_name: string | null
          owner_phone: string | null
          owner_user_id: string | null
          payment_due_day: number | null
          qa_source_building_id: string | null
          reserve_fund_rate_percent: number | null
          slug: string
          status: string
          updated_at: string
          water_pricing_type: string
        }
        ComputedFields: never
        Insert: {
          address: string
          billing_generation_day?: number | null
          code: string
          created_at?: string
          created_by?: string | null
          default_electricity_rate?: number | null
          default_water_rate?: number | null
          description?: string | null
          electricity_pricing_type?: string
          grace_period_days?: number
          id?: string
          is_hidden?: boolean
          is_qa?: boolean
          meter_reading_day?: number | null
          name: string
          operational_start_month?: number | null
          operational_start_year?: number | null
          owner_email?: string | null
          owner_name?: string | null
          owner_phone?: string | null
          owner_user_id?: string | null
          payment_due_day?: number | null
          qa_source_building_id?: string | null
          reserve_fund_rate_percent?: number | null
          slug: string
          status?: string
          updated_at?: string
          water_pricing_type?: string
        }
        Update: {
          address?: string
          billing_generation_day?: number | null
          code?: string
          created_at?: string
          created_by?: string | null
          default_electricity_rate?: number | null
          default_water_rate?: number | null
          description?: string | null
          electricity_pricing_type?: string
          grace_period_days?: number
          id?: string
          is_hidden?: boolean
          is_qa?: boolean
          meter_reading_day?: number | null
          name?: string
          operational_start_month?: number | null
          operational_start_year?: number | null
          owner_email?: string | null
          owner_name?: string | null
          owner_phone?: string | null
          owner_user_id?: string | null
          payment_due_day?: number | null
          qa_source_building_id?: string | null
          reserve_fund_rate_percent?: number | null
          slug?: string
          status?: string
          updated_at?: string
          water_pricing_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "buildings_qa_source_building_id_fkey"
            columns: ["qa_source_building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_amendments: {
        Row: {
          after_terms: Json | null
          applied_at: string | null
          applied_by: string | null
          before_terms: Json | null
          cancellation_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          changes: NonNullable<Json>
          contract_id: string
          created_at: string
          created_by: string | null
          effective_date: string
          id: string
          public_content: string
          published_at: string | null
          published_by: string | null
          sequence_no: number
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          after_terms?: Json | null
          applied_at?: string | null
          applied_by?: string | null
          before_terms?: Json | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          changes: NonNullable<Json>
          contract_id: string
          created_at?: string
          created_by?: string | null
          effective_date: string
          id?: string
          public_content: string
          published_at?: string | null
          published_by?: string | null
          sequence_no: number
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          after_terms?: Json | null
          applied_at?: string | null
          applied_by?: string | null
          before_terms?: Json | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          changes?: NonNullable<Json>
          contract_id?: string
          created_at?: string
          created_by?: string | null
          effective_date?: string
          id?: string
          public_content?: string
          published_at?: string | null
          published_by?: string | null
          sequence_no?: number
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contract_amendments_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contract_browse_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_amendments_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_checkout_final_bills: {
        Row: {
          checkout_id: string
          id: string
          issued_at: string
          issued_by: string | null
          operation_id: string
          preview: NonNullable<Json>
          snapshot_hash: string
        }
        ComputedFields: never
        Insert: {
          checkout_id: string
          id?: string
          issued_at?: string
          issued_by?: string | null
          operation_id: string
          preview: NonNullable<Json>
          snapshot_hash: string
        }
        Update: {
          checkout_id?: string
          id?: string
          issued_at?: string
          issued_by?: string | null
          operation_id?: string
          preview?: NonNullable<Json>
          snapshot_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "contract_checkout_final_bills_checkout_id_fkey"
            columns: ["checkout_id"]
            isOneToOne: true
            referencedRelation: "contract_checkouts"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_checkout_refunds: {
        Row: {
          amount: number
          created_at: string
          id: string
          note: string | null
          operation_id: string
          paid_at: string
          payment_method: string
          recorded_by: string | null
          source_id: string
          statement_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          note?: string | null
          operation_id: string
          paid_at: string
          payment_method: string
          recorded_by?: string | null
          source_id: string
          statement_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          note?: string | null
          operation_id?: string
          paid_at?: string
          payment_method?: string
          recorded_by?: string | null
          source_id?: string
          statement_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contract_checkout_refunds_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "contract_checkout_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_checkout_refunds_statement_id_fkey"
            columns: ["statement_id"]
            isOneToOne: false
            referencedRelation: "contract_checkout_statements"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_checkout_sources: {
        Row: {
          approved_amount: number
          approved_by: string | null
          contract_id: string
          created_at: string
          id: string
          operation_id: string | null
          payment_id: string | null
          reason: string | null
          source_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_amount: number
          approved_by?: string | null
          contract_id: string
          created_at?: string
          id?: string
          operation_id?: string | null
          payment_id?: string | null
          reason?: string | null
          source_type: string
          updated_at?: string
        }
        Update: {
          approved_amount?: number
          approved_by?: string | null
          contract_id?: string
          created_at?: string
          id?: string
          operation_id?: string | null
          payment_id?: string | null
          reason?: string | null
          source_type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contract_checkout_sources_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contract_browse_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_checkout_sources_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_checkout_sources_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: true
            referencedRelation: "contract_payments"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_checkout_statements: {
        Row: {
          checkout_id: string
          code: string
          confirmed_at: string
          confirmed_by: string | null
          id: string
          operation_id: string
          preview: NonNullable<Json>
          snapshot_hash: string
        }
        ComputedFields: never
        Insert: {
          checkout_id: string
          code: string
          confirmed_at?: string
          confirmed_by?: string | null
          id?: string
          operation_id: string
          preview: NonNullable<Json>
          snapshot_hash: string
        }
        Update: {
          checkout_id?: string
          code?: string
          confirmed_at?: string
          confirmed_by?: string | null
          id?: string
          operation_id?: string
          preview?: NonNullable<Json>
          snapshot_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "contract_checkout_statements_checkout_id_fkey"
            columns: ["checkout_id"]
            isOneToOne: true
            referencedRelation: "contract_checkouts"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_checkouts: {
        Row: {
          actual_return_date: string
          building_id: string
          charge_modes: NonNullable<Json>
          contract_id: string
          created_at: string
          electricity: Json | null
          financial_mode: string
          id: string
          pricing_snapshot: Json | null
          reason: string
          returned_by: string | null
          returned_operation_id: string | null
          status: string
          updated_at: string
          water: Json | null
        }
        ComputedFields: never
        Insert: {
          actual_return_date: string
          building_id: string
          charge_modes?: NonNullable<Json>
          contract_id: string
          created_at?: string
          electricity?: Json | null
          financial_mode?: string
          id?: string
          pricing_snapshot?: Json | null
          reason: string
          returned_by?: string | null
          returned_operation_id?: string | null
          status?: string
          updated_at?: string
          water?: Json | null
        }
        Update: {
          actual_return_date?: string
          building_id?: string
          charge_modes?: NonNullable<Json>
          contract_id?: string
          created_at?: string
          electricity?: Json | null
          financial_mode?: string
          id?: string
          pricing_snapshot?: Json | null
          reason?: string
          returned_by?: string | null
          returned_operation_id?: string | null
          status?: string
          updated_at?: string
          water?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "contract_checkouts_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_checkouts_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: true
            referencedRelation: "contract_browse_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_checkouts_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: true
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_create_drafts: {
        Row: {
          payload: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          payload: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          payload?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      contract_deposit_shortfall_acks: {
        Row: {
          acknowledged_by: string
          amount: number
          contract_id: string
          created_at: string
          id: string
          operation_id: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_by: string
          amount: number
          contract_id: string
          created_at?: string
          id?: string
          operation_id: string
          reason: string
        }
        Update: {
          acknowledged_by?: string
          amount?: number
          contract_id?: string
          created_at?: string
          id?: string
          operation_id?: string
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "contract_deposit_shortfall_acks_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contract_browse_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_deposit_shortfall_acks_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_documents: {
        Row: {
          amendment_id: string | null
          building_id: string
          contract_id: string
          created_at: string
          id: string
          issued_at: string | null
          issued_by: string | null
          last_error_code: string | null
          replaces_document_id: string | null
          sha256: string | null
          signed_at: string | null
          signed_by: string | null
          signed_date: string
          size_bytes: number | null
          snapshot: NonNullable<Json>
          status: string
          storage_path: string | null
          template_key: string
          template_version: number
          type: string
          version_no: number
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        ComputedFields: never
        Insert: {
          amendment_id?: string | null
          building_id: string
          contract_id: string
          created_at?: string
          id?: string
          issued_at?: string | null
          issued_by?: string | null
          last_error_code?: string | null
          replaces_document_id?: string | null
          sha256?: string | null
          signed_at?: string | null
          signed_by?: string | null
          signed_date: string
          size_bytes?: number | null
          snapshot: NonNullable<Json>
          status?: string
          storage_path?: string | null
          template_key: string
          template_version: number
          type: string
          version_no: number
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          amendment_id?: string | null
          building_id?: string
          contract_id?: string
          created_at?: string
          id?: string
          issued_at?: string | null
          issued_by?: string | null
          last_error_code?: string | null
          replaces_document_id?: string | null
          sha256?: string | null
          signed_at?: string | null
          signed_by?: string | null
          signed_date?: string
          size_bytes?: number | null
          snapshot?: NonNullable<Json>
          status?: string
          storage_path?: string | null
          template_key?: string
          template_version?: number
          type?: string
          version_no?: number
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contract_documents_amendment_id_fkey"
            columns: ["amendment_id"]
            isOneToOne: false
            referencedRelation: "contract_amendments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_documents_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_documents_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contract_browse_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_documents_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_documents_replaces_document_id_fkey"
            columns: ["replaces_document_id"]
            isOneToOne: false
            referencedRelation: "contract_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_inventory_items: {
        Row: {
          condition: string
          contract_id: string
          created_at: string
          id: string
          name: string
          note: string | null
          quantity: number
          sort_order: number
          unit_value: number | null
        }
        ComputedFields: never
        Insert: {
          condition: string
          contract_id: string
          created_at?: string
          id?: string
          name: string
          note?: string | null
          quantity: number
          sort_order?: number
          unit_value?: number | null
        }
        Update: {
          condition?: string
          contract_id?: string
          created_at?: string
          id?: string
          name?: string
          note?: string | null
          quantity?: number
          sort_order?: number
          unit_value?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "contract_inventory_items_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contract_browse_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_inventory_items_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_occupants: {
        Row: {
          billing_counted: boolean
          contract_id: string
          created_at: string
          id: string
          move_in_date: string
          move_out_date: string | null
          role: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          billing_counted?: boolean
          contract_id: string
          created_at?: string
          id?: string
          move_in_date: string
          move_out_date?: string | null
          role?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          billing_counted?: boolean
          contract_id?: string
          created_at?: string
          id?: string
          move_in_date?: string
          move_out_date?: string | null
          role?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contract_occupants_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contract_browse_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_occupants_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_occupants_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_payments: {
        Row: {
          amount: number
          contract_id: string
          covered_period_end: string | null
          covered_period_start: string | null
          created_at: string
          id: string
          note: string | null
          paid_at: string
          payment_method: string | null
          payment_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          contract_id: string
          covered_period_end?: string | null
          covered_period_start?: string | null
          created_at?: string
          id?: string
          note?: string | null
          paid_at: string
          payment_method?: string | null
          payment_type: string
          updated_at?: string
        }
        Update: {
          amount?: number
          contract_id?: string
          covered_period_end?: string | null
          covered_period_start?: string | null
          created_at?: string
          id?: string
          note?: string | null
          paid_at?: string
          payment_method?: string | null
          payment_type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contract_payments_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contract_browse_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_payments_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_renewals: {
        Row: {
          contract_id: string
          created_at: string
          created_by: string | null
          id: string
          mode: string
          new_contract_id: string | null
          new_end_date: string
          new_monthly_rent: number
          old_end_date: string
          old_monthly_rent: number
          operation_id: string | null
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          contract_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          mode: string
          new_contract_id?: string | null
          new_end_date: string
          new_monthly_rent: number
          old_end_date: string
          old_monthly_rent: number
          operation_id?: string | null
          reason?: string | null
        }
        Update: {
          contract_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          mode?: string
          new_contract_id?: string | null
          new_end_date?: string
          new_monthly_rent?: number
          old_end_date?: string
          old_monthly_rent?: number
          operation_id?: string | null
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contract_renewals_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contract_browse_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_renewals_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_renewals_new_contract_id_fkey"
            columns: ["new_contract_id"]
            isOneToOne: false
            referencedRelation: "contract_browse_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_renewals_new_contract_id_fkey"
            columns: ["new_contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_services: {
        Row: {
          amount: number
          catalog_id: string
          contract_id: string
          created_at: string | null
          id: string
          is_enabled: boolean
          notes: string | null
          quantity: number
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          catalog_id: string
          contract_id: string
          created_at?: string | null
          id?: string
          is_enabled?: boolean
          notes?: string | null
          quantity?: number
          updated_at?: string | null
        }
        Update: {
          amount?: number
          catalog_id?: string
          contract_id?: string
          created_at?: string | null
          id?: string
          is_enabled?: boolean
          notes?: string | null
          quantity?: number
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contract_services_catalog_id_fkey"
            columns: ["catalog_id"]
            isOneToOne: false
            referencedRelation: "service_catalog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_services_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contract_browse_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_services_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_vehicles: {
        Row: {
          contract_id: string
          created_at: string
          id: string
          note: string | null
          owner_name: string
          plate_number: string
          sort_order: number
          updated_at: string
          vehicle_type: string | null
        }
        ComputedFields: never
        Insert: {
          contract_id: string
          created_at?: string
          id?: string
          note?: string | null
          owner_name: string
          plate_number: string
          sort_order?: number
          updated_at?: string
          vehicle_type?: string | null
        }
        Update: {
          contract_id?: string
          created_at?: string
          id?: string
          note?: string | null
          owner_name?: string
          plate_number?: string
          sort_order?: number
          updated_at?: string
          vehicle_type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contract_vehicles_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contract_browse_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_vehicles_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      contracts: {
        Row: {
          building_id: string
          contract_code: string
          created_at: string
          deposit: number
          discount_amount: number
          end_date: string
          id: string
          monthly_rent: number
          notes: string | null
          occupant_count: number
          original_end_date: string | null
          payment_due_day: number | null
          previous_contract_id: string | null
          renewal_count: number
          room_id: string
          start_date: string
          status: string
          surcharge_amount: number
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          building_id: string
          contract_code: string
          created_at?: string
          deposit?: number
          discount_amount?: number
          end_date: string
          id?: string
          monthly_rent: number
          notes?: string | null
          occupant_count?: number
          original_end_date?: string | null
          payment_due_day?: number | null
          previous_contract_id?: string | null
          renewal_count?: number
          room_id: string
          start_date: string
          status?: string
          surcharge_amount?: number
          tenant_id: string
          updated_at?: string
        }
        Update: {
          building_id?: string
          contract_code?: string
          created_at?: string
          deposit?: number
          discount_amount?: number
          end_date?: string
          id?: string
          monthly_rent?: number
          notes?: string | null
          occupant_count?: number
          original_end_date?: string | null
          payment_due_day?: number | null
          previous_contract_id?: string | null
          renewal_count?: number
          room_id?: string
          start_date?: string
          status?: string
          surcharge_amount?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contracts_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_previous_contract_id_fkey"
            columns: ["previous_contract_id"]
            isOneToOne: false
            referencedRelation: "contract_browse_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_previous_contract_id_fkey"
            columns: ["previous_contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      identity_ocr_usage: {
        Row: {
          cost_micro_usd: number | null
          created_at: string
          id: string
          input_tokens: number | null
          model: string | null
          output_tokens: number | null
          reserved_micro_usd: number
          settled_at: string | null
          status: string
          usage_date: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cost_micro_usd?: number | null
          created_at?: string
          id?: string
          input_tokens?: number | null
          model?: string | null
          output_tokens?: number | null
          reserved_micro_usd: number
          settled_at?: string | null
          status: string
          usage_date?: string
          user_id: string
        }
        Update: {
          cost_micro_usd?: number | null
          created_at?: string
          id?: string
          input_tokens?: number | null
          model?: string | null
          output_tokens?: number | null
          reserved_micro_usd?: number
          settled_at?: string | null
          status?: string
          usage_date?: string
          user_id?: string
        }
        Relationships: []
      }
      invoice_charges: {
        Row: {
          amount: number
          charge_type: string
          created_at: string
          id: string
          invoice_id: string
          label: string
          metadata: NonNullable<Json>
          quantity: number
          sort_order: number
          source_id: string | null
          source_type: string | null
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          amount?: number
          charge_type: string
          created_at?: string
          id?: string
          invoice_id: string
          label: string
          metadata?: NonNullable<Json>
          quantity?: number
          sort_order?: number
          source_id?: string | null
          source_type?: string | null
          unit_price?: number
        }
        Update: {
          amount?: number
          charge_type?: string
          created_at?: string
          id?: string
          invoice_id?: string
          label?: string
          metadata?: NonNullable<Json>
          quantity?: number
          sort_order?: number
          source_id?: string | null
          source_type?: string | null
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "invoice_charges_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoice_browse_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_charges_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_email_deliveries: {
        Row: {
          accepted_at: string | null
          attempt_count: number
          billing_period_id: string
          bounced_at: string | null
          building_id: string
          complained_at: string | null
          created_at: string
          created_by: string | null
          delivered_at: string | null
          failed_at: string | null
          id: string
          idempotency_key: string
          invoice_id: string
          last_error_code: string | null
          last_error_message: string | null
          lease_expires_at: string | null
          locked_by: string | null
          next_attempt_at: string | null
          provider_email_id: string | null
          provider_event_at: string | null
          recipient_email: string | null
          resend_released_at: string | null
          skip_reason: string | null
          skipped_at: string | null
          source: string
          status: string
          supersedes_delivery_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          attempt_count?: number
          billing_period_id: string
          bounced_at?: string | null
          building_id: string
          complained_at?: string | null
          created_at?: string
          created_by?: string | null
          delivered_at?: string | null
          failed_at?: string | null
          id?: string
          idempotency_key?: string
          invoice_id: string
          last_error_code?: string | null
          last_error_message?: string | null
          lease_expires_at?: string | null
          locked_by?: string | null
          next_attempt_at?: string | null
          provider_email_id?: string | null
          provider_event_at?: string | null
          recipient_email?: string | null
          resend_released_at?: string | null
          skip_reason?: string | null
          skipped_at?: string | null
          source: string
          status: string
          supersedes_delivery_id?: string | null
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          attempt_count?: number
          billing_period_id?: string
          bounced_at?: string | null
          building_id?: string
          complained_at?: string | null
          created_at?: string
          created_by?: string | null
          delivered_at?: string | null
          failed_at?: string | null
          id?: string
          idempotency_key?: string
          invoice_id?: string
          last_error_code?: string | null
          last_error_message?: string | null
          lease_expires_at?: string | null
          locked_by?: string | null
          next_attempt_at?: string | null
          provider_email_id?: string | null
          provider_event_at?: string | null
          recipient_email?: string | null
          resend_released_at?: string | null
          skip_reason?: string | null
          skipped_at?: string | null
          source?: string
          status?: string
          supersedes_delivery_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoice_email_deliveries_billing_period_id_fkey"
            columns: ["billing_period_id"]
            isOneToOne: false
            referencedRelation: "billing_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_email_deliveries_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_email_deliveries_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoice_browse_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_email_deliveries_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_email_deliveries_supersedes_delivery_id_fkey"
            columns: ["supersedes_delivery_id"]
            isOneToOne: false
            referencedRelation: "invoice_email_deliveries"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_email_webhook_events: {
        Row: {
          event_created_at: string
          event_type: string
          id: string
          provider_email_id: string
          received_at: string
          svix_id: string
        }
        ComputedFields: never
        Insert: {
          event_created_at: string
          event_type: string
          id?: string
          provider_email_id: string
          received_at?: string
          svix_id: string
        }
        Update: {
          event_created_at?: string
          event_type?: string
          id?: string
          provider_email_id?: string
          received_at?: string
          svix_id?: string
        }
        Relationships: []
      }
      invoice_payments: {
        Row: {
          amount: number
          checkout_source_id: string | null
          checkout_statement_id: string | null
          created_at: string
          delete_reason: string | null
          deleted_at: string | null
          deleted_by: string | null
          funding_source: string
          id: string
          invoice_id: string
          note: string | null
          paid_at: string
          payment_method: string | null
          recorded_by: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          checkout_source_id?: string | null
          checkout_statement_id?: string | null
          created_at?: string
          delete_reason?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          funding_source?: string
          id?: string
          invoice_id: string
          note?: string | null
          paid_at: string
          payment_method?: string | null
          recorded_by?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          checkout_source_id?: string | null
          checkout_statement_id?: string | null
          created_at?: string
          delete_reason?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          funding_source?: string
          id?: string
          invoice_id?: string
          note?: string | null
          paid_at?: string
          payment_method?: string | null
          recorded_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoice_payments_checkout_source_id_fkey"
            columns: ["checkout_source_id"]
            isOneToOne: false
            referencedRelation: "contract_checkout_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_payments_checkout_statement_id_fkey"
            columns: ["checkout_statement_id"]
            isOneToOne: false
            referencedRelation: "contract_checkout_statements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_payments_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoice_browse_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_payments_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          balance_amount: number
          billing_period_id: string
          contract_id: string
          created_at: string
          discount_amount: number
          due_date: string | null
          grace_period_days: number
          id: string
          invoice_code: string
          invoice_profile_snapshot: Json | null
          issued_at: string | null
          notes: string | null
          overdue_date: string | null
          paid_amount: number
          paid_at: string | null
          room_id: string
          status: string
          subtotal_amount: number
          superseded_by_invoice_id: string | null
          supersedes_invoice_id: string | null
          surcharge_amount: number
          tenant_id: string
          total_amount: number
          updated_at: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        ComputedFields: never
        Insert: {
          balance_amount?: number
          billing_period_id: string
          contract_id: string
          created_at?: string
          discount_amount?: number
          due_date?: string | null
          grace_period_days?: number
          id?: string
          invoice_code: string
          invoice_profile_snapshot?: Json | null
          issued_at?: string | null
          notes?: string | null
          overdue_date?: never
          paid_amount?: number
          paid_at?: string | null
          room_id: string
          status?: string
          subtotal_amount?: number
          superseded_by_invoice_id?: string | null
          supersedes_invoice_id?: string | null
          surcharge_amount?: number
          tenant_id: string
          total_amount?: number
          updated_at?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          balance_amount?: number
          billing_period_id?: string
          contract_id?: string
          created_at?: string
          discount_amount?: number
          due_date?: string | null
          grace_period_days?: number
          id?: string
          invoice_code?: string
          invoice_profile_snapshot?: Json | null
          issued_at?: string | null
          notes?: string | null
          overdue_date?: never
          paid_amount?: number
          paid_at?: string | null
          room_id?: string
          status?: string
          subtotal_amount?: number
          superseded_by_invoice_id?: string | null
          supersedes_invoice_id?: string | null
          surcharge_amount?: number
          tenant_id?: string
          total_amount?: number
          updated_at?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoices_billing_period_id_fkey"
            columns: ["billing_period_id"]
            isOneToOne: false
            referencedRelation: "billing_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contract_browse_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_superseded_by_invoice_id_fkey"
            columns: ["superseded_by_invoice_id"]
            isOneToOne: false
            referencedRelation: "invoice_browse_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_superseded_by_invoice_id_fkey"
            columns: ["superseded_by_invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_supersedes_invoice_id_fkey"
            columns: ["supersedes_invoice_id"]
            isOneToOne: false
            referencedRelation: "invoice_browse_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_supersedes_invoice_id_fkey"
            columns: ["supersedes_invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      meter_readings: {
        Row: {
          adjustment_reason: string | null
          building_id: string
          consumption: number | null
          contract_id: string | null
          created_at: string | null
          id: string
          is_adjusted: boolean
          is_estimated: boolean
          meter_type: string
          new_reading: number | null
          notes: string | null
          old_reading: number | null
          period_month: number
          period_year: number
          reading_date: string
          reading_type: string
          reading_value: number
          recorded_by: string | null
          room_id: string
          updated_at: string | null
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          adjustment_reason?: string | null
          building_id: string
          consumption?: number | null
          contract_id?: string | null
          created_at?: string | null
          id?: string
          is_adjusted?: boolean
          is_estimated?: boolean
          meter_type: string
          new_reading?: number | null
          notes?: string | null
          old_reading?: number | null
          period_month: number
          period_year: number
          reading_date: string
          reading_type: string
          reading_value: number
          recorded_by?: string | null
          room_id: string
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          adjustment_reason?: string | null
          building_id?: string
          consumption?: number | null
          contract_id?: string | null
          created_at?: string | null
          id?: string
          is_adjusted?: boolean
          is_estimated?: boolean
          meter_type?: string
          new_reading?: number | null
          notes?: string | null
          old_reading?: number | null
          period_month?: number
          period_year?: number
          reading_date?: string
          reading_type?: string
          reading_value?: number
          recorded_by?: string | null
          room_id?: string
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "meter_readings_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meter_readings_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contract_browse_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meter_readings_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meter_readings_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      operations_report_periods: {
        Row: {
          auto_closed: boolean
          building_id: string
          close_reason: string | null
          close_source: string | null
          closed_at: string | null
          closed_by: string | null
          created_at: string
          id: string
          period_month: number
          period_year: number
          reopen_reason: string | null
          reopened_at: string | null
          reopened_by: string | null
          reserve_allocation_mode: string
          reserve_allocation_note: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auto_closed?: boolean
          building_id: string
          close_reason?: string | null
          close_source?: string | null
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          id?: string
          period_month: number
          period_year: number
          reopen_reason?: string | null
          reopened_at?: string | null
          reopened_by?: string | null
          reserve_allocation_mode?: string
          reserve_allocation_note?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          auto_closed?: boolean
          building_id?: string
          close_reason?: string | null
          close_source?: string | null
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          id?: string
          period_month?: number
          period_year?: number
          reopen_reason?: string | null
          reopened_at?: string | null
          reopened_by?: string | null
          reserve_allocation_mode?: string
          reserve_allocation_note?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "operations_report_periods_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
        ]
      }
      prepaid_expenses: {
        Row: {
          building_id: string
          category: string
          created_at: string
          created_by: string | null
          end_date: string
          id: string
          monthly_amount: number
          name: string
          note: string | null
          receipt_url: string | null
          start_date: string
          status: string
          total_amount: number
          total_months: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          building_id: string
          category: string
          created_at?: string
          created_by?: string | null
          end_date: string
          id?: string
          monthly_amount: number
          name: string
          note?: string | null
          receipt_url?: string | null
          start_date: string
          status?: string
          total_amount: number
          total_months: number
          updated_at?: string
        }
        Update: {
          building_id?: string
          category?: string
          created_at?: string
          created_by?: string | null
          end_date?: string
          id?: string
          monthly_amount?: number
          name?: string
          note?: string | null
          receipt_url?: string | null
          start_date?: string
          status?: string
          total_amount?: number
          total_months?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "prepaid_expenses_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
        ]
      }
      recurring_expenses: {
        Row: {
          anchor_day: number
          building_id: string
          category: string
          created_at: string
          created_by: string | null
          estimated_amount: number
          frequency: string
          id: string
          is_active: boolean
          name: string
          next_reminder_at: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          anchor_day: number
          building_id: string
          category: string
          created_at?: string
          created_by?: string | null
          estimated_amount: number
          frequency: string
          id?: string
          is_active?: boolean
          name: string
          next_reminder_at: string
          updated_at?: string
        }
        Update: {
          anchor_day?: number
          building_id?: string
          category?: string
          created_at?: string
          created_by?: string | null
          estimated_amount?: number
          frequency?: string
          id?: string
          is_active?: boolean
          name?: string
          next_reminder_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "recurring_expenses_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
        ]
      }
      reserve_fund_transactions: {
        Row: {
          amount: number
          billing_period_id: string | null
          created_at: string
          created_by: string | null
          date: string
          fund_id: string
          id: string
          idempotency_key: string | null
          issued_revenue: number | null
          linked_expense_id: string | null
          linked_other_income_id: string | null
          note: string | null
          period_month: number | null
          period_year: number | null
          reserve_rate_percent: number | null
          source: string
          type: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          billing_period_id?: string | null
          created_at?: string
          created_by?: string | null
          date: string
          fund_id: string
          id?: string
          idempotency_key?: string | null
          issued_revenue?: number | null
          linked_expense_id?: string | null
          linked_other_income_id?: string | null
          note?: string | null
          period_month?: number | null
          period_year?: number | null
          reserve_rate_percent?: number | null
          source?: string
          type: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          amount?: number
          billing_period_id?: string | null
          created_at?: string
          created_by?: string | null
          date?: string
          fund_id?: string
          id?: string
          idempotency_key?: string | null
          issued_revenue?: number | null
          linked_expense_id?: string | null
          linked_other_income_id?: string | null
          note?: string | null
          period_month?: number | null
          period_year?: number | null
          reserve_rate_percent?: number | null
          source?: string
          type?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reserve_fund_transactions_billing_period_id_fkey"
            columns: ["billing_period_id"]
            isOneToOne: false
            referencedRelation: "billing_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reserve_fund_transactions_fund_id_fkey"
            columns: ["fund_id"]
            isOneToOne: false
            referencedRelation: "reserve_funds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reserve_fund_transactions_linked_expense_id_fkey"
            columns: ["linked_expense_id"]
            isOneToOne: false
            referencedRelation: "building_expenses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reserve_fund_transactions_linked_other_income_id_fkey"
            columns: ["linked_other_income_id"]
            isOneToOne: false
            referencedRelation: "building_other_incomes"
            referencedColumns: ["id"]
          },
        ]
      }
      reserve_funds: {
        Row: {
          building_id: string
          created_at: string
          id: string
        }
        ComputedFields: never
        Insert: {
          building_id: string
          created_at?: string
          id?: string
        }
        Update: {
          building_id?: string
          created_at?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reserve_funds_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: true
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
        ]
      }
      room_inventory_items: {
        Row: {
          condition: string
          created_at: string
          id: string
          name: string
          note: string | null
          quantity: number
          room_id: string
          sort_order: number
          unit_value: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          condition?: string
          created_at?: string
          id?: string
          name: string
          note?: string | null
          quantity?: number
          room_id: string
          sort_order?: number
          unit_value?: number | null
          updated_at?: string
        }
        Update: {
          condition?: string
          created_at?: string
          id?: string
          name?: string
          note?: string | null
          quantity?: number
          room_id?: string
          sort_order?: number
          unit_value?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "room_inventory_items_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      rooms: {
        Row: {
          area: number | null
          building_id: string
          code: string
          created_at: string
          description: string | null
          floor: number
          id: string
          monthly_rent: number
          room_number: string
          slug: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          area?: number | null
          building_id: string
          code: string
          created_at?: string
          description?: string | null
          floor?: number
          id?: string
          monthly_rent?: number
          room_number: string
          slug: string
          status?: string
          updated_at?: string
        }
        Update: {
          area?: number | null
          building_id?: string
          code?: string
          created_at?: string
          description?: string | null
          floor?: number
          id?: string
          monthly_rent?: number
          room_number?: string
          slug?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rooms_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
        ]
      }
      service_catalog: {
        Row: {
          building_id: string | null
          code: string
          created_at: string | null
          default_amount: number
          description: string | null
          id: string
          is_active: boolean
          name: string
          pricing_type: string
          sort_order: number
          unit: string | null
        }
        ComputedFields: never
        Insert: {
          building_id?: string | null
          code: string
          created_at?: string | null
          default_amount?: number
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          pricing_type: string
          sort_order?: number
          unit?: string | null
        }
        Update: {
          building_id?: string | null
          code?: string
          created_at?: string | null
          default_amount?: number
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          pricing_type?: string
          sort_order?: number
          unit?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "service_catalog_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
        ]
      }
      shared_expense_buildings: {
        Row: {
          building_id: string
          created_at: string
          id: string
          shared_expense_id: string
        }
        ComputedFields: never
        Insert: {
          building_id: string
          created_at?: string
          id?: string
          shared_expense_id: string
        }
        Update: {
          building_id?: string
          created_at?: string
          id?: string
          shared_expense_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shared_expense_buildings_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shared_expense_buildings_shared_expense_id_fkey"
            columns: ["shared_expense_id"]
            isOneToOne: false
            referencedRelation: "shared_expenses"
            referencedColumns: ["id"]
          },
        ]
      }
      shared_expenses: {
        Row: {
          amount: number
          category: string
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          name: string
          note: string | null
          owner_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          category: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          name: string
          note?: string | null
          owner_id: string
          updated_at?: string
        }
        Update: {
          amount?: number
          category?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          name?: string
          note?: string | null
          owner_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      support_requests: {
        Row: {
          attachment_path: string | null
          building_id: string
          contract_id: string
          created_at: string
          description: string
          id: string
          invoice_id: string | null
          public_response: string | null
          responded_at: string | null
          status: string
          tenant_id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attachment_path?: string | null
          building_id: string
          contract_id: string
          created_at?: string
          description: string
          id?: string
          invoice_id?: string | null
          public_response?: string | null
          responded_at?: string | null
          status?: string
          tenant_id: string
          title: string
          updated_at?: string
        }
        Update: {
          attachment_path?: string | null
          building_id?: string
          contract_id?: string
          created_at?: string
          description?: string
          id?: string
          invoice_id?: string | null
          public_response?: string | null
          responded_at?: string | null
          status?: string
          tenant_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_requests_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_requests_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contract_browse_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_requests_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_requests_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoice_browse_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_requests_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_requests_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_announcements: {
        Row: {
          audience: NonNullable<Json>
          body: string
          building_id: string
          created_at: string
          created_by: string
          id: string
          idempotency_key: string
          title: string
        }
        ComputedFields: never
        Insert: {
          audience: NonNullable<Json>
          body: string
          building_id: string
          created_at?: string
          created_by: string
          id?: string
          idempotency_key: string
          title: string
        }
        Update: {
          audience?: NonNullable<Json>
          body?: string
          building_id?: string
          created_at?: string
          created_by?: string
          id?: string
          idempotency_key?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_announcements_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_notification_recipients: {
        Row: {
          created_at: string
          id: string
          notification_id: string
          read_at: string | null
          skip_reason: string | null
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          notification_id: string
          read_at?: string | null
          skip_reason?: string | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          notification_id?: string
          read_at?: string | null
          skip_reason?: string | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_notification_recipients_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "tenant_notifications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_notification_recipients_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_notifications: {
        Row: {
          announcement_id: string | null
          building_id: string
          created_at: string
          id: string
          invoice_id: string | null
          kind: string
          push_fanout_checkpoint: string | null
          push_fanout_state: string
        }
        ComputedFields: never
        Insert: {
          announcement_id?: string | null
          building_id: string
          created_at?: string
          id?: string
          invoice_id?: string | null
          kind: string
          push_fanout_checkpoint?: string | null
          push_fanout_state?: string
        }
        Update: {
          announcement_id?: string | null
          building_id?: string
          created_at?: string
          id?: string
          invoice_id?: string | null
          kind?: string
          push_fanout_checkpoint?: string | null
          push_fanout_state?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_notifications_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "tenant_announcements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_notifications_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_notifications_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoice_browse_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_notifications_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_push_deliveries: {
        Row: {
          accepted_at: string | null
          attempt_count: number
          binding_version: number
          created_at: string
          id: string
          last_error_code: string | null
          lease_expires_at: string | null
          locked_by: string | null
          next_attempt_at: string | null
          recipient_id: string
          status: string
          subscription_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          attempt_count?: number
          binding_version: number
          created_at?: string
          id?: string
          last_error_code?: string | null
          lease_expires_at?: string | null
          locked_by?: string | null
          next_attempt_at?: string | null
          recipient_id: string
          status?: string
          subscription_id: string
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          attempt_count?: number
          binding_version?: number
          created_at?: string
          id?: string
          last_error_code?: string | null
          lease_expires_at?: string | null
          locked_by?: string | null
          next_attempt_at?: string | null
          recipient_id?: string
          status?: string
          subscription_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_push_deliveries_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "tenant_notification_recipients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_push_deliveries_subscription_id_fkey"
            columns: ["subscription_id"]
            isOneToOne: false
            referencedRelation: "tenant_push_subscriptions"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_push_subscriptions: {
        Row: {
          auth_secret: string
          auth_user_id: string
          binding_version: number
          created_at: string
          disabled_reason: string | null
          eligible_from: string
          endpoint: string
          id: string
          last_success_at: string | null
          p256dh: string
          status: string
          tenant_id: string
          updated_at: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          auth_secret: string
          auth_user_id: string
          binding_version?: number
          created_at?: string
          disabled_reason?: string | null
          eligible_from?: string
          endpoint: string
          id?: string
          last_success_at?: string | null
          p256dh: string
          status?: string
          tenant_id: string
          updated_at?: string
          user_agent?: string | null
        }
        Update: {
          auth_secret?: string
          auth_user_id?: string
          binding_version?: number
          created_at?: string
          disabled_reason?: string | null
          eligible_from?: string
          endpoint?: string
          id?: string
          last_success_at?: string | null
          p256dh?: string
          status?: string
          tenant_id?: string
          updated_at?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tenant_push_subscriptions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_user_links: {
        Row: {
          approval_claim_token: string | null
          auth_user_id: string
          created_at: string
          id: string
          status: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approval_claim_token?: string | null
          auth_user_id: string
          created_at?: string
          id?: string
          status?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          approval_claim_token?: string | null
          auth_user_id?: string
          created_at?: string
          id?: string
          status?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_user_links_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenants: {
        Row: {
          code: string
          created_at: string
          date_of_birth: string | null
          email: string | null
          emergency_contact_name: string | null
          emergency_contact_phone: string | null
          full_name: string
          gender: string | null
          id: string
          id_card_back_path: string | null
          id_card_front_path: string | null
          id_issued_date: string | null
          id_issued_place: string | null
          id_number: string | null
          notes: string | null
          occupation: string | null
          permanent_address: string | null
          phone: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          date_of_birth?: string | null
          email?: string | null
          emergency_contact_name?: string | null
          emergency_contact_phone?: string | null
          full_name: string
          gender?: string | null
          id?: string
          id_card_back_path?: string | null
          id_card_front_path?: string | null
          id_issued_date?: string | null
          id_issued_place?: string | null
          id_number?: string | null
          notes?: string | null
          occupation?: string | null
          permanent_address?: string | null
          phone: string
          status?: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          date_of_birth?: string | null
          email?: string | null
          emergency_contact_name?: string | null
          emergency_contact_phone?: string | null
          full_name?: string
          gender?: string | null
          id?: string
          id_card_back_path?: string | null
          id_card_front_path?: string | null
          id_issued_date?: string | null
          id_issued_place?: string | null
          id_number?: string | null
          notes?: string | null
          occupation?: string | null
          permanent_address?: string | null
          phone?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_building_assignments: {
        Row: {
          approval_claim_token: string | null
          building_id: string
          can_delete_master_data: boolean
          created_at: string
          created_by: string | null
          id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          approval_claim_token?: string | null
          building_id: string
          can_delete_master_data?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          approval_claim_token?: string | null
          building_id?: string
          can_delete_master_data?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_building_assignments_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      contract_browse_rows: {
        Row: {
          building_id: string | null
          building_name: string | null
          building_sort_name: string | null
          contract_code: string | null
          contract_sort_code: string | null
          created_at: string | null
          deposit: number | null
          discount_amount: number | null
          end_date: string | null
          id: string | null
          monthly_rent: number | null
          notes: string | null
          occupant_count: number | null
          original_end_date: string | null
          payment_due_day: number | null
          previous_contract_id: string | null
          renewal_count: number | null
          room_building_id: string | null
          room_code: string | null
          room_floor: number | null
          room_id: string | null
          room_number: string | null
          room_sort_number: string | null
          start_date: string | null
          status: string | null
          surcharge_amount: number | null
          tenant_code: string | null
          tenant_id: string | null
          tenant_name: string | null
          tenant_phone: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "contracts_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_previous_contract_id_fkey"
            columns: ["previous_contract_id"]
            isOneToOne: false
            referencedRelation: "contract_browse_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_previous_contract_id_fkey"
            columns: ["previous_contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rooms_building_id_fkey"
            columns: ["room_building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_browse_rows: {
        Row: {
          balance_amount: number | null
          billing_period_id: string | null
          building_id: string | null
          building_name: string | null
          building_slug: string | null
          building_sort_name: string | null
          contract_code: string | null
          contract_id: string | null
          contract_sort_code: string | null
          due_date: string | null
          grace_period_days: number | null
          id: string | null
          invoice_code: string | null
          invoice_sort_code: string | null
          issued_at: string | null
          notes: string | null
          overdue_date: string | null
          paid_amount: number | null
          period_month: number | null
          period_year: number | null
          room_floor: number | null
          room_id: string | null
          room_number: string | null
          room_sort_number: string | null
          status: string | null
          tenant_id: string | null
          tenant_name: string | null
          tenant_phone: string | null
          total_amount: number | null
          void_reason: string | null
          voided_at: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "billing_periods_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_billing_period_id_fkey"
            columns: ["billing_period_id"]
            isOneToOne: false
            referencedRelation: "billing_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contract_browse_rows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      acquire_ai_provider_request: {
        Args: {
          p_cooldown_ms: number
          p_daily_limit: number
          p_failure_threshold: number
          p_now?: string
          p_provider: string
        }
        Returns: {
          allowed: boolean
          reason: string
          retry_after_seconds: number
        }[]
      }
      add_invoice_adjustment_with_audit: {
        Args: {
          p_actor_id: string
          p_amount: number
          p_correlation_id: string
          p_expected_updated_at: string
          p_invoice_id: string
          p_label: string
          p_reason: string
          p_reference_invoice_id: string
        }
        Returns: Json
      }
      allocate_shared_expense: {
        Args: {
          p_actor_id: string
          p_period_month: number
          p_period_year: number
          p_shared_expense_id: string
        }
        Returns: {
          amount: number
          building_id: string
          expense_id: string
        }[]
      }
      append_access_request_created_audit: {
        Args: { p_actor_id: string; p_request_id: string }
        Returns: boolean
      }
      apply_due_contract_amendments: {
        Args: { p_as_of?: string; p_building_id?: string }
        Returns: {
          after_terms: Json | null
          applied_at: string | null
          applied_by: string | null
          before_terms: Json | null
          cancellation_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          changes: NonNullable<Json>
          contract_id: string
          created_at: string
          created_by: string | null
          effective_date: string
          id: string
          public_content: string
          published_at: string | null
          published_by: string | null
          sequence_no: number
          status: string
          title: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "contract_amendments"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      apply_inventory_template: {
        Args: { p_building_id: string; p_mode: string; p_room_ids: string[] }
        Returns: Json
      }
      apply_invoice_email_webhook_event: {
        Args: {
          p_event_created_at: string
          p_event_type: string
          p_provider_email_id: string
          p_svix_id: string
        }
        Returns: Json
      }
      begin_ai_chat_turn: {
        Args: {
          p_content: string
          p_conversation_id: string
          p_expires_at: string
          p_history_limit: number
          p_user_id: string
        }
        Returns: Json
      }
      billing_audit_search_page: {
        Args: {
          p_actions: string[]
          p_actor_ids: string[]
          p_correlation_id: string
          p_cursor: string
          p_cursor_id: string
          p_from: string
          p_limit: number
          p_period_id: string
          p_query: string
          p_to: string
        }
        Returns: {
          action: string
          actor_id: string | null
          after_data: Json | null
          before_data: Json | null
          billing_period_id: string | null
          building_id: string | null
          correlation_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string
          id: string
          metadata: NonNullable<Json>
          operation_id: string | null
          period_month: number | null
          period_year: number | null
        }[]
        SetofOptions: {
          from: "*"
          to: "billing_audit_events"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      billing_period_input_snapshot: {
        Args: { p_period_id: string }
        Returns: Json
      }
      bulk_master_data_action: {
        Args: { p_action: string; p_entity: string; p_ids: string[] }
        Returns: {
          id: string
          reason: string
          succeeded: boolean
        }[]
      }
      bulk_tenant_status_action: {
        Args: { p_action: string; p_items: Json }
        Returns: {
          id: string
          reason: string
          succeeded: boolean
        }[]
      }
      cancel_ai_action_plan: {
        Args: { p_plan_id: string; p_user_id: string }
        Returns: {
          action_type: string
          building_id: string | null
          confirmed_at: string | null
          conversation_id: string
          created_at: string
          error: Json | null
          executed_at: string | null
          execution_lease_until: string | null
          expires_at: string
          id: string
          idempotency_key: string
          normalized_payload: NonNullable<Json>
          payload_hash: string
          preview: NonNullable<Json>
          resource_versions: NonNullable<Json>
          result: Json | null
          status: string
          summary: string
          title: string
          updated_at: string
          user_id: string
          warnings: NonNullable<Json>
        }[]
        SetofOptions: {
          from: "*"
          to: "ai_action_plans"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      cancel_contract_amendment: {
        Args: {
          p_actor_id: string
          p_amendment_id: string
          p_expected_updated_at: string
          p_operation_id?: string
          p_reason: string
        }
        Returns: {
          after_terms: Json | null
          applied_at: string | null
          applied_by: string | null
          before_terms: Json | null
          cancellation_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          changes: NonNullable<Json>
          contract_id: string
          created_at: string
          created_by: string | null
          effective_date: string
          id: string
          public_content: string
          published_at: string | null
          published_by: string | null
          sequence_no: number
          status: string
          title: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "contract_amendments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      claim_ai_action_plan:
        | {
            Args: { p_plan_id: string; p_user_id: string }
            Returns: {
              action_type: string
              building_id: string | null
              confirmed_at: string | null
              conversation_id: string
              created_at: string
              error: Json | null
              executed_at: string | null
              execution_lease_until: string | null
              expires_at: string
              id: string
              idempotency_key: string
              normalized_payload: NonNullable<Json>
              payload_hash: string
              preview: NonNullable<Json>
              resource_versions: NonNullable<Json>
              result: Json | null
              status: string
              summary: string
              title: string
              updated_at: string
              user_id: string
              warnings: NonNullable<Json>
            }[]
            SetofOptions: {
              from: "*"
              to: "ai_action_plans"
              isOneToOne: false
              isSetofReturn: true
            }
          }
        | {
            Args: {
              p_lease_seconds: number
              p_plan_id: string
              p_user_id: string
            }
            Returns: {
              action_type: string
              building_id: string | null
              confirmed_at: string | null
              conversation_id: string
              created_at: string
              error: Json | null
              executed_at: string | null
              execution_lease_until: string | null
              expires_at: string
              id: string
              idempotency_key: string
              normalized_payload: NonNullable<Json>
              payload_hash: string
              preview: NonNullable<Json>
              resource_versions: NonNullable<Json>
              result: Json | null
              status: string
              summary: string
              title: string
              updated_at: string
              user_id: string
              warnings: NonNullable<Json>
            }[]
            SetofOptions: {
              from: "*"
              to: "ai_action_plans"
              isOneToOne: false
              isSetofReturn: true
            }
          }
      claim_invoice_email_deliveries: {
        Args: { p_limit?: number; p_worker_id: string }
        Returns: {
          accepted_at: string | null
          attempt_count: number
          billing_period_id: string
          bounced_at: string | null
          building_id: string
          complained_at: string | null
          created_at: string
          created_by: string | null
          delivered_at: string | null
          failed_at: string | null
          id: string
          idempotency_key: string
          invoice_id: string
          last_error_code: string | null
          last_error_message: string | null
          lease_expires_at: string | null
          locked_by: string | null
          next_attempt_at: string | null
          provider_email_id: string | null
          provider_event_at: string | null
          recipient_email: string | null
          resend_released_at: string | null
          skip_reason: string | null
          skipped_at: string | null
          source: string
          status: string
          supersedes_delivery_id: string | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "invoice_email_deliveries"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_stale_audit_operations: {
        Args: {
          p_lease_seconds?: number
          p_limit?: number
          p_worker_id: string
        }
        Returns: {
          action: string
          actor_id: string | null
          attempt_count: number
          audit_event_id: string | null
          building_id: string | null
          completed_at: string | null
          created_at: string
          entity_id: string | null
          entity_type: string
          id: string
          idempotency_key: string
          intent_data: NonNullable<Json>
          last_error_code: string | null
          lease_owner: string | null
          lease_until: string | null
          outcome_data: Json | null
          status: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "audit_operations"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_stale_contract_documents: {
        Args: { p_older_than: string }
        Returns: {
          amendment_id: string | null
          building_id: string
          contract_id: string
          created_at: string
          id: string
          issued_at: string | null
          issued_by: string | null
          last_error_code: string | null
          replaces_document_id: string | null
          sha256: string | null
          signed_at: string | null
          signed_by: string | null
          signed_date: string
          size_bytes: number | null
          snapshot: NonNullable<Json>
          status: string
          storage_path: string | null
          template_key: string
          template_version: number
          type: string
          version_no: number
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "contract_documents"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_tenant_push_deliveries: {
        Args: { p_lease_seconds: number; p_limit: number; p_worker: string }
        Returns: {
          attempt_count: number
          auth_secret: string
          binding_version: number
          created_at: string
          endpoint: string
          id: string
          notification_created_at: string
          notification_id: string
          p256dh: string
          recipient_id: string
          subscription_id: string
          tenant_id: string
        }[]
      }
      cleanup_expired_ai_conversations: {
        Args: { p_limit?: number }
        Returns: number
      }
      cleanup_expired_ai_rate_limits: {
        Args: { p_limit?: number }
        Returns: number
      }
      clone_building_for_qa: {
        Args: {
          p_actor: string
          p_idempotency_key: string
          p_name: string
          p_source_building: string
        }
        Returns: Json
      }
      clone_building_for_qa_sanitized: {
        Args: {
          p_actor: string
          p_idempotency_key: string
          p_name: string
          p_source_building: string
        }
        Returns: Json
      }
      close_billing_period_atomic: {
        Args: {
          p_accrual_amount: number
          p_actor_id: string
          p_correlation_id: string
          p_expected_issued_revenue: number
          p_issued_profit: number
          p_period_id: string
          p_reserve_rate_percent: number
        }
        Returns: Json
      }
      close_operations_report_with_audit: {
        Args: {
          p_accrual_amount: number
          p_actor_id: string
          p_billing_period_id: string
          p_building_id: string
          p_close_source: string
          p_issued_revenue: number
          p_period_month: number
          p_period_year: number
          p_reserve_rate_percent: number
        }
        Returns: Json
      }
      complete_ai_action_plan: {
        Args: { p_plan_id: string; p_result: Json; p_user_id: string }
        Returns: {
          action_type: string
          building_id: string | null
          confirmed_at: string | null
          conversation_id: string
          created_at: string
          error: Json | null
          executed_at: string | null
          execution_lease_until: string | null
          expires_at: string
          id: string
          idempotency_key: string
          normalized_payload: NonNullable<Json>
          payload_hash: string
          preview: NonNullable<Json>
          resource_versions: NonNullable<Json>
          result: Json | null
          status: string
          summary: string
          title: string
          updated_at: string
          user_id: string
          warnings: NonNullable<Json>
        }[]
        SetofOptions: {
          from: "*"
          to: "ai_action_plans"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      complete_audit_operation: {
        Args: {
          p_after_data?: Json
          p_before_data?: Json
          p_metadata?: Json
          p_operation_id: string
          p_outcome_data?: Json
        }
        Returns: {
          action: string
          actor_id: string | null
          attempt_count: number
          audit_event_id: string | null
          building_id: string | null
          completed_at: string | null
          created_at: string
          entity_id: string | null
          entity_type: string
          id: string
          idempotency_key: string
          intent_data: NonNullable<Json>
          last_error_code: string | null
          lease_owner: string | null
          lease_until: string | null
          outcome_data: Json | null
          status: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "audit_operations"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      consume_ai_rate_limit: {
        Args: {
          p_limit: number
          p_now?: string
          p_scope: string
          p_subject_hash: string
          p_window_seconds: number
        }
        Returns: {
          allowed: boolean
          remaining: number
          retry_after_seconds: number
        }[]
      }
      contract_checkout_ack_deposit_shortfall: {
        Args: {
          p_actor_id: string
          p_amount: number
          p_contract_id: string
          p_operation_id: string
          p_reason: string
        }
        Returns: Json
      }
      contract_checkout_audit: {
        Args: {
          p_action: string
          p_actor_id: string
          p_contract_id: string
          p_data: Json
          p_operation_id: string
        }
        Returns: undefined
      }
      contract_checkout_charge: {
        Args: {
          p_actor_id: string
          p_amount: number
          p_contract_id: string
          p_label: string
          p_note: string
          p_operation_id: string
        }
        Returns: Json
      }
      contract_checkout_confirm: {
        Args: {
          p_actor_id: string
          p_contract_id: string
          p_operation_id: string
          p_snapshot_hash: string
        }
        Returns: Json
      }
      contract_checkout_correct: {
        Args: {
          p_actor_id: string
          p_amount: number
          p_contract_id: string
          p_expected_updated_at: string
          p_invoice_id: string
          p_label: string
          p_operation_id: string
          p_reason: string
        }
        Returns: Json
      }
      contract_checkout_credit: {
        Args: {
          p_actor_id: string
          p_amount: number
          p_contract_id: string
          p_operation_id: string
          p_payment_id: string
          p_reason: string
        }
        Returns: Json
      }
      contract_checkout_get: { Args: { p_contract_id: string }; Returns: Json }
      contract_checkout_issue_final: {
        Args: {
          p_actor_id: string
          p_contract_id: string
          p_operation_id: string
          p_snapshot_hash: string
        }
        Returns: Json
      }
      contract_checkout_preview: {
        Args: { p_contract_id: string }
        Returns: Json
      }
      contract_checkout_refund: {
        Args: {
          p_actor_id: string
          p_amount: number
          p_contract_id: string
          p_note: string
          p_operation_id: string
          p_paid_at: string
          p_payment_method: string
        }
        Returns: Json
      }
      contract_checkout_return: {
        Args: {
          p_actor_id: string
          p_contract_id: string
          p_expected_updated_at: string
          p_financial_mode?: string
          p_operation_id: string
        }
        Returns: Json
      }
      contract_checkout_save: {
        Args: { p_actor_id: string; p_contract_id: string; p_input: Json }
        Returns: Json
      }
      contract_checkout_save_charge_modes: {
        Args: {
          p_actor_id: string
          p_contract_id: string
          p_expected_updated_at: string
          p_modes: Json
        }
        Returns: Json
      }
      contract_checkout_source_balance: {
        Args: { p_source_id: string }
        Returns: number
      }
      contract_checkout_undo_cash: {
        Args: {
          p_actor_id: string
          p_contract_id: string
          p_invoice_id: string
          p_payment_id: string
          p_reason: string
        }
        Returns: Json
      }
      contract_deposit_received: {
        Args: { p_contract_id: string }
        Returns: number
      }
      contract_deposit_reconcile: {
        Args: {
          p_actor_id: string
          p_items: Json
          p_note: string
          p_operation_id: string
        }
        Returns: Json
      }
      create_billing_incidental_charge_with_audit: {
        Args: {
          p_actor_id: string
          p_amount: number
          p_billing_period_id: string
          p_contract_id: string
          p_label: string
          p_note: string
          p_operation_id: string
        }
        Returns: {
          amount: number
          billing_period_id: string
          contract_id: string
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          id: string
          label: string
          note: string | null
          operation_id: string
          room_id: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "billing_incidental_charges"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      create_building_with_rooms: {
        Args: {
          p_actor_id: string
          p_assign_owner: string
          p_building: Json
          p_request_id: string
          p_rooms: Json
        }
        Returns: Json
      }
      create_contract_amendment_draft: {
        Args: {
          p_actor_id: string
          p_changes: Json
          p_contract_id: string
          p_effective_date: string
          p_operation_id?: string
          p_public_content: string
          p_title: string
        }
        Returns: {
          after_terms: Json | null
          applied_at: string | null
          applied_by: string | null
          before_terms: Json | null
          cancellation_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          changes: NonNullable<Json>
          contract_id: string
          created_at: string
          created_by: string | null
          effective_date: string
          id: string
          public_content: string
          published_at: string | null
          published_by: string | null
          sequence_no: number
          status: string
          title: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "contract_amendments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_contract_full: {
        Args: {
          p_actor_id: string
          p_contract: Json
          p_inventory: Json
          p_occupants: Json
          p_request_id: string
          p_services: Json
          p_vehicles: Json
        }
        Returns: Json
      }
      create_contract_with_handover: {
        Args: {
          p_building_id: string
          p_deposit: number
          p_discount_amount: number
          p_end_date: string
          p_handover_electricity_reading: number
          p_handover_reading_date: string
          p_handover_water_reading: number
          p_monthly_rent: number
          p_notes: string
          p_occupant_count: number
          p_payment_due_day: number
          p_recorded_by: string
          p_room_id: string
          p_start_date: string
          p_status: string
          p_surcharge_amount: number
          p_tenant_id: string
        }
        Returns: {
          building_id: string
          contract_code: string
          created_at: string
          deposit: number
          discount_amount: number
          end_date: string
          id: string
          monthly_rent: number
          notes: string | null
          occupant_count: number
          original_end_date: string | null
          payment_due_day: number | null
          previous_contract_id: string | null
          renewal_count: number
          room_id: string
          start_date: string
          status: string
          surcharge_amount: number
          tenant_id: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "contracts"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      create_contract_with_handover_and_inventory: {
        Args: {
          p_building_id: string
          p_deposit: number
          p_discount_amount: number
          p_end_date: string
          p_handover_electricity_reading: number
          p_handover_reading_date: string
          p_handover_water_reading: number
          p_inventory: Json
          p_monthly_rent: number
          p_notes: string
          p_occupant_count: number
          p_payment_due_day: number
          p_recorded_by: string
          p_room_id: string
          p_start_date: string
          p_status: string
          p_surcharge_amount: number
          p_tenant_id: string
        }
        Returns: {
          building_id: string
          contract_code: string
          created_at: string
          deposit: number
          discount_amount: number
          end_date: string
          id: string
          monthly_rent: number
          notes: string | null
          occupant_count: number
          original_end_date: string | null
          payment_due_day: number | null
          previous_contract_id: string | null
          renewal_count: number
          room_id: string
          start_date: string
          status: string
          surcharge_amount: number
          tenant_id: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "contracts"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      create_reserve_funded_expense_with_audit: {
        Args: {
          p_actor_id: string
          p_amount: number
          p_building_id: string
          p_category: string
          p_expense_date: string
          p_note: string
          p_payee: string
          p_payment_method: string
          p_period_month: number
          p_period_year: number
        }
        Returns: Json
      }
      create_rooms_batch: {
        Args: { p_building_id: string; p_rooms: Json }
        Returns: {
          area: number | null
          building_id: string
          code: string
          created_at: string
          description: string | null
          floor: number
          id: string
          monthly_rent: number
          room_number: string
          slug: string
          status: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "rooms"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      create_rooms_batch_idempotent: {
        Args: {
          p_actor_id: string
          p_apply_inventory: boolean
          p_building_id: string
          p_request_id: string
          p_rooms: Json
        }
        Returns: Json
      }
      dashboard_source_snapshot: {
        Args: {
          p_building_ids: string[]
          p_current_month: number
          p_current_year: number
          p_expiring_soon: string
          p_expiring_urgent: string
          p_today: string
        }
        Returns: Json
      }
      delete_billing_incidental_charge_with_audit: {
        Args: {
          p_actor_id: string
          p_billing_period_id: string
          p_charge_id: string
          p_expected_updated_at: string
        }
        Returns: {
          amount: number
          billing_period_id: string
          contract_id: string
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          id: string
          label: string
          note: string | null
          operation_id: string
          room_id: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "billing_incidental_charges"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      delete_building_with_audit: {
        Args: {
          p_actor_id: string
          p_building_id: string
          p_operation_id: string
        }
        Returns: boolean
      }
      delete_contract_amendment_draft: {
        Args: {
          p_actor_id: string
          p_amendment_id: string
          p_expected_updated_at: string
          p_operation_id?: string
        }
        Returns: undefined
      }
      delete_room_with_audit: {
        Args: {
          p_actor_id: string
          p_building_id: string
          p_reason: string
          p_room_id: string
        }
        Returns: boolean
      }
      enqueue_invoice_email_delivery: {
        Args: { p_actor_id: string; p_invoice_id: string }
        Returns: Json
      }
      expire_stale_tenant_push_work: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      fail_ai_action_plan: {
        Args: { p_error: Json; p_plan_id: string; p_user_id: string }
        Returns: {
          action_type: string
          building_id: string | null
          confirmed_at: string | null
          conversation_id: string
          created_at: string
          error: Json | null
          executed_at: string | null
          execution_lease_until: string | null
          expires_at: string
          id: string
          idempotency_key: string
          normalized_payload: NonNullable<Json>
          payload_hash: string
          preview: NonNullable<Json>
          resource_versions: NonNullable<Json>
          result: Json | null
          status: string
          summary: string
          title: string
          updated_at: string
          user_id: string
          warnings: NonNullable<Json>
        }[]
        SetofOptions: {
          from: "*"
          to: "ai_action_plans"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      fail_contract_document: {
        Args: { p_document_id: string; p_error_code: string }
        Returns: {
          amendment_id: string | null
          building_id: string
          contract_id: string
          created_at: string
          id: string
          issued_at: string | null
          issued_by: string | null
          last_error_code: string | null
          replaces_document_id: string | null
          sha256: string | null
          signed_at: string | null
          signed_by: string | null
          signed_date: string
          size_bytes: number | null
          snapshot: NonNullable<Json>
          status: string
          storage_path: string | null
          template_key: string
          template_version: number
          type: string
          version_no: number
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "contract_documents"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      fan_out_tenant_push_notifications: {
        Args: { p_limit?: number }
        Returns: Json
      }
      finalize_contract_document: {
        Args: {
          p_actor_id: string
          p_document_id: string
          p_sha256: string
          p_size_bytes: number
          p_storage_path: string
        }
        Returns: {
          amendment_id: string | null
          building_id: string
          contract_id: string
          created_at: string
          id: string
          issued_at: string | null
          issued_by: string | null
          last_error_code: string | null
          replaces_document_id: string | null
          sha256: string | null
          signed_at: string | null
          signed_by: string | null
          signed_date: string
          size_bytes: number | null
          snapshot: NonNullable<Json>
          status: string
          storage_path: string | null
          template_key: string
          template_version: number
          type: string
          version_no: number
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "contract_documents"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      find_handover_inventory: {
        Args: { p_contract_id: string }
        Returns: Json
      }
      invoice_email_normalize_recipient: {
        Args: { p_email: string }
        Returns: string
      }
      invoice_profile_template_is_valid: {
        Args: { p_template: string }
        Returns: boolean
      }
      is_valid_contract_amendment_changes: {
        Args: { changes: Json }
        Returns: boolean
      }
      issue_and_pay: {
        Args: {
          p_actor_id: string
          p_contract_id: string
          p_correlation_id?: string
          p_draft: Json
          p_due_date: string
          p_grace_period_days: number
          p_issued_at: string
          p_note: string
          p_payment_date: string
          p_payment_method: string
          p_period_id: string
        }
        Returns: {
          balance_amount: number
          billing_period_id: string
          contract_id: string
          created_at: string
          discount_amount: number
          due_date: string | null
          grace_period_days: number
          id: string
          invoice_code: string
          invoice_profile_snapshot: Json | null
          issued_at: string | null
          notes: string | null
          overdue_date: string | null
          paid_amount: number
          paid_at: string | null
          room_id: string
          status: string
          subtotal_amount: number
          superseded_by_invoice_id: string | null
          supersedes_invoice_id: string | null
          surcharge_amount: number
          tenant_id: string
          total_amount: number
          updated_at: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "invoices"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      issue_and_pay_legacy: {
        Args: {
          p_actor_id: string
          p_contract_id: string
          p_correlation_id?: string
          p_draft: Json
          p_due_date: string
          p_issued_at: string
          p_note: string
          p_payment_date: string
          p_payment_method: string
          p_period_id: string
        }
        Returns: {
          balance_amount: number
          billing_period_id: string
          contract_id: string
          created_at: string
          discount_amount: number
          due_date: string | null
          grace_period_days: number
          id: string
          invoice_code: string
          invoice_profile_snapshot: Json | null
          issued_at: string | null
          notes: string | null
          overdue_date: string | null
          paid_amount: number
          paid_at: string | null
          room_id: string
          status: string
          subtotal_amount: number
          superseded_by_invoice_id: string | null
          supersedes_invoice_id: string | null
          surcharge_amount: number
          tenant_id: string
          total_amount: number
          updated_at: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "invoices"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      issue_period_invoices: {
        Args: {
          p_actor_id: string
          p_correlation_id?: string
          p_drafts: Json
          p_issued_at: string
          p_period_id: string
          p_requested_contract_ids: string[]
        }
        Returns: {
          balance_amount: number
          billing_period_id: string
          contract_id: string
          created_at: string
          discount_amount: number
          due_date: string | null
          grace_period_days: number
          id: string
          invoice_code: string
          invoice_profile_snapshot: Json | null
          issued_at: string | null
          notes: string | null
          overdue_date: string | null
          paid_amount: number
          paid_at: string | null
          room_id: string
          status: string
          subtotal_amount: number
          superseded_by_invoice_id: string | null
          supersedes_invoice_id: string | null
          surcharge_amount: number
          tenant_id: string
          total_amount: number
          updated_at: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "invoices"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      issue_period_invoices_legacy: {
        Args: {
          p_actor_id: string
          p_correlation_id?: string
          p_drafts: Json
          p_due_date: string
          p_issued_at: string
          p_period_id: string
          p_requested_contract_ids: string[]
        }
        Returns: {
          balance_amount: number
          billing_period_id: string
          contract_id: string
          created_at: string
          discount_amount: number
          due_date: string | null
          grace_period_days: number
          id: string
          invoice_code: string
          invoice_profile_snapshot: Json | null
          issued_at: string | null
          notes: string | null
          overdue_date: string | null
          paid_amount: number
          paid_at: string | null
          room_id: string
          status: string
          subtotal_amount: number
          superseded_by_invoice_id: string | null
          supersedes_invoice_id: string | null
          surcharge_amount: number
          tenant_id: string
          total_amount: number
          updated_at: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "invoices"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      lock_profit_allocation: {
        Args: { p_actor_id: string; p_payload: Json }
        Returns: Json
      }
      mark_ai_action_plan_stale: {
        Args: { p_error: Json; p_plan_id: string; p_user_id: string }
        Returns: {
          action_type: string
          building_id: string | null
          confirmed_at: string | null
          conversation_id: string
          created_at: string
          error: Json | null
          executed_at: string | null
          execution_lease_until: string | null
          expires_at: string
          id: string
          idempotency_key: string
          normalized_payload: NonNullable<Json>
          payload_hash: string
          preview: NonNullable<Json>
          resource_versions: NonNullable<Json>
          result: Json | null
          status: string
          summary: string
          title: string
          updated_at: string
          user_id: string
          warnings: NonNullable<Json>
        }[]
        SetofOptions: {
          from: "*"
          to: "ai_action_plans"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      mark_contract_document_signed: {
        Args: { p_actor_id: string; p_document_id: string }
        Returns: {
          amendment_id: string | null
          building_id: string
          contract_id: string
          created_at: string
          id: string
          issued_at: string | null
          issued_by: string | null
          last_error_code: string | null
          replaces_document_id: string | null
          sha256: string | null
          signed_at: string | null
          signed_by: string | null
          signed_date: string
          size_bytes: number | null
          snapshot: NonNullable<Json>
          status: string
          storage_path: string | null
          template_key: string
          template_version: number
          type: string
          version_no: number
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "contract_documents"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      mutate_building_other_income: {
        Args: {
          p_action: string
          p_actor_id: string
          p_income_id: string
          p_payload: Json
        }
        Returns: Json
      }
      mutate_profit_distribution: {
        Args: {
          p_action: string
          p_actor_id: string
          p_distribution_id: string
          p_payload: Json
        }
        Returns: Json
      }
      normalize_tenant_id_number: { Args: { p_value: string }; Returns: string }
      normalize_tenant_phone: { Args: { p_value: string }; Returns: string }
      open_or_get_billing_period_with_audit: {
        Args: {
          p_action_plan_id?: string
          p_actor_id: string
          p_building_id: string
          p_idempotency_key?: string
          p_period_month: number
          p_period_year: number
          p_source?: string
        }
        Returns: {
          building_id: string
          closed_at: string
          created: boolean
          created_at: string
          id: string
          issued_at: string
          opened_by: string
          period_month: number
          period_year: number
          status: string
          updated_at: string
        }[]
      }
      operations_report_finance_snapshot: {
        Args: {
          p_building_id: string
          p_period_month: number
          p_period_year: number
        }
        Returns: Json
      }
      operations_report_snapshot: {
        Args: {
          p_building_id: string
          p_period_month: number
          p_period_year: number
        }
        Returns: Json
      }
      owner_has_building_scope: {
        Args: { p_building_id: string }
        Returns: boolean
      }
      peek_tenant_identity_conflict_limit: {
        Args: {
          p_limit: number
          p_now?: string
          p_subject_hash: string
          p_window_seconds: number
        }
        Returns: {
          allowed: boolean
          retry_after_seconds: number
        }[]
      }
      preview_tenant_announcement_audience: {
        Args: { p_audience: Json; p_building_id: string }
        Returns: {
          active_device_count: number
          full_name: string
          has_portal_account: boolean
          room_id: string
          room_number: string
          tenant_id: string
        }[]
      }
      profit_share_split: {
        Args: { p_amount: number; p_plan_id: string }
        Returns: {
          amount: number
          is_remainder_recipient: boolean
          ratio_bp: number
          shareholder_id: string
        }[]
      }
      publish_contract_amendment: {
        Args: {
          p_actor_id: string
          p_amendment_id: string
          p_expected_updated_at: string
          p_operation_id?: string
          p_today?: string
        }
        Returns: {
          after_terms: Json | null
          applied_at: string | null
          applied_by: string | null
          before_terms: Json | null
          cancellation_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          changes: NonNullable<Json>
          contract_id: string
          created_at: string
          created_by: string | null
          effective_date: string
          id: string
          public_content: string
          published_at: string | null
          published_by: string | null
          sequence_no: number
          status: string
          title: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "contract_amendments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      publish_tenant_announcement: {
        Args: {
          p_actor: string
          p_audience: Json
          p_body: string
          p_building: string
          p_expected_recipient_ids: string[]
          p_idempotency_key: string
          p_title: string
        }
        Returns: Json
      }
      purge_expired_tenant_notifications: {
        Args: { p_batch_size?: number; p_max_batches?: number }
        Returns: number
      }
      purge_expired_tenant_push_deliveries: {
        Args: { p_batch_size?: number; p_max_batches?: number }
        Returns: number
      }
      record_ai_invoice_payments_with_audit: {
        Args: {
          p_actor_id: string
          p_correlation_id: string
          p_note: string
          p_payment_date: string
          p_payment_method: string
          p_payments: Json
          p_period_id: string
        }
        Returns: Json
      }
      record_ai_provider_outcome: {
        Args: {
          p_failure_threshold: number
          p_now?: string
          p_provider: string
          p_succeeded: boolean
        }
        Returns: undefined
      }
      record_bulk_payments: {
        Args: {
          p_actor_id: string
          p_correlation_id?: string
          p_payments: Json
        }
        Returns: {
          amount: number
          checkout_source_id: string | null
          checkout_statement_id: string | null
          created_at: string
          delete_reason: string | null
          deleted_at: string | null
          deleted_by: string | null
          funding_source: string
          id: string
          invoice_id: string
          note: string | null
          paid_at: string
          payment_method: string | null
          recorded_by: string | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "invoice_payments"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      record_bulk_payments_idempotent: {
        Args: { p_actor_id: string; p_operation_id: string; p_payments: Json }
        Returns: {
          amount: number
          checkout_source_id: string | null
          checkout_statement_id: string | null
          created_at: string
          delete_reason: string | null
          deleted_at: string | null
          deleted_by: string | null
          funding_source: string
          id: string
          invoice_id: string
          note: string | null
          paid_at: string
          payment_method: string | null
          recorded_by: string | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "invoice_payments"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      record_tenant_identity_conflicts: {
        Args: {
          p_now?: string
          p_subject_hash: string
          p_units: number
          p_window_seconds: number
        }
        Returns: undefined
      }
      refresh_invoice_profile_snapshot_with_audit: {
        Args: {
          p_actor_id: string
          p_invoice_id: string
          p_operation_id?: string
        }
        Returns: boolean
      }
      refresh_reserve_accrual_with_audit: {
        Args: {
          p_accrual_amount: number
          p_actor_id: string
          p_billing_period_id: string
          p_building_id: string
          p_issued_revenue: number
          p_period_month: number
          p_period_year: number
          p_reserve_rate_percent: number
        }
        Returns: Json
      }
      reissue_invoice_with_audit: {
        Args: {
          p_actor_id: string
          p_correlation_id: string
          p_draft: Json
          p_due_date: string
          p_expected_updated_at: string
          p_grace_period_days: number
          p_issued_at: string
          p_notes: string
          p_reason: string
          p_voided_invoice_id: string
        }
        Returns: {
          balance_amount: number
          billing_period_id: string
          contract_id: string
          created_at: string
          discount_amount: number
          due_date: string | null
          grace_period_days: number
          id: string
          invoice_code: string
          invoice_profile_snapshot: Json | null
          issued_at: string | null
          notes: string | null
          overdue_date: string | null
          paid_amount: number
          paid_at: string | null
          room_id: string
          status: string
          subtotal_amount: number
          superseded_by_invoice_id: string | null
          supersedes_invoice_id: string | null
          surcharge_amount: number
          tenant_id: string
          total_amount: number
          updated_at: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "invoices"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      reissue_invoice_with_audit_legacy: {
        Args: {
          p_actor_id: string
          p_correlation_id: string
          p_draft: Json
          p_due_date: string
          p_expected_updated_at: string
          p_issued_at: string
          p_notes: string
          p_reason: string
          p_voided_invoice_id: string
        }
        Returns: {
          balance_amount: number
          billing_period_id: string
          contract_id: string
          created_at: string
          discount_amount: number
          due_date: string | null
          grace_period_days: number
          id: string
          invoice_code: string
          invoice_profile_snapshot: Json | null
          issued_at: string | null
          notes: string | null
          overdue_date: string | null
          paid_amount: number
          paid_at: string | null
          room_id: string
          status: string
          subtotal_amount: number
          superseded_by_invoice_id: string | null
          supersedes_invoice_id: string | null
          surcharge_amount: number
          tenant_id: string
          total_amount: number
          updated_at: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "invoices"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      release_identity_ocr: { Args: { p_id: string }; Returns: undefined }
      render_invoice_profile_snapshot: {
        Args: {
          p_building_id: string
          p_invoice_code: string
          p_period_id: string
          p_room_id: string
          p_snapshotted_at?: string
        }
        Returns: Json
      }
      renew_contract_atomic: {
        Args: {
          p_actor_id: string
          p_contract_id: string
          p_correlation_id: string
          p_mode: string
          p_new_end_date: string
          p_new_monthly_rent: number
          p_operation_id: string
          p_reason: string
        }
        Returns: Json
      }
      reopen_billing_period_atomic: {
        Args: {
          p_actor_id: string
          p_correlation_id: string
          p_period_id: string
          p_reason: string
        }
        Returns: Json
      }
      reopen_operations_report_with_audit: {
        Args: {
          p_actor_id: string
          p_building_id: string
          p_period_month: number
          p_period_year: number
          p_reason: string
        }
        Returns: Json
      }
      replace_contract_inventory: {
        Args: { p_contract_id: string; p_items: Json }
        Returns: {
          condition: string
          contract_id: string
          created_at: string
          id: string
          name: string
          note: string | null
          quantity: number
          sort_order: number
          unit_value: number | null
        }[]
        SetofOptions: {
          from: "*"
          to: "contract_inventory_items"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      replace_inventory_template: {
        Args: { p_building_id: string; p_items: Json }
        Returns: {
          building_id: string
          condition: string
          created_at: string
          id: string
          name: string
          note: string | null
          quantity: number
          sort_order: number
          unit_value: number | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "building_inventory_templates"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      replace_room_inventory: {
        Args: { p_items: Json; p_room_id: string }
        Returns: {
          condition: string
          created_at: string
          id: string
          name: string
          note: string | null
          quantity: number
          room_id: string
          sort_order: number
          unit_value: number | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "room_inventory_items"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      resend_invoice_email_delivery: {
        Args: {
          p_actor_id: string
          p_confirm_duplicate?: boolean
          p_invoice_id: string
        }
        Returns: Json
      }
      reserve_contract_document: {
        Args: {
          p_actor_id: string
          p_amendment_id: string
          p_contract_id: string
          p_replaces_document_id: string
          p_signed_date: string
          p_snapshot: Json
          p_template_key: string
          p_template_version: number
          p_type: string
          p_void_reason: string
        }
        Returns: {
          amendment_id: string | null
          building_id: string
          contract_id: string
          created_at: string
          id: string
          issued_at: string | null
          issued_by: string | null
          last_error_code: string | null
          replaces_document_id: string | null
          sha256: string | null
          signed_at: string | null
          signed_by: string | null
          signed_date: string
          size_bytes: number | null
          snapshot: NonNullable<Json>
          status: string
          storage_path: string | null
          template_key: string
          template_version: number
          type: string
          version_no: number
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "contract_documents"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      reserve_identity_ocr: {
        Args: {
          p_budget_micro_usd: number
          p_global_limit: number
          p_reserve_micro_usd: number
          p_user_id: string
          p_user_limit: number
        }
        Returns: string
      }
      save_meter_readings_with_audit: {
        Args: {
          p_action_plan_id?: string
          p_actor_id: string
          p_idempotency_key?: string
          p_readings: Json
          p_source?: string
        }
        Returns: {
          adjustment_reason: string | null
          building_id: string
          consumption: number | null
          contract_id: string | null
          created_at: string | null
          id: string
          is_adjusted: boolean
          is_estimated: boolean
          meter_type: string
          new_reading: number | null
          notes: string | null
          old_reading: number | null
          period_month: number
          period_year: number
          reading_date: string
          reading_type: string
          reading_value: number
          recorded_by: string | null
          room_id: string
          updated_at: string | null
          updated_by: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "meter_readings"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      save_profit_share_plan: {
        Args: { p_actor_id: string; p_payload: Json }
        Returns: Json
      }
      save_utility_usage_override_with_audit: {
        Args: {
          p_action_plan_id?: string
          p_actor_id: string
          p_billing_period_id: string
          p_expected_updated_at: string
          p_idempotency_key?: string
          p_override: Json
          p_source?: string
        }
        Returns: {
          approved_at: string | null
          approved_by: string | null
          billable_usage: number
          billing_period_id: string
          created_at: string
          created_by: string | null
          current_reading_id: string | null
          current_reading_value: number
          id: string
          meter_type: string
          new_meter_start_value: number | null
          note: string | null
          old_meter_final_value: number | null
          previous_reading_id: string | null
          previous_reading_value: number
          reason: string
          room_id: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "billing_utility_usages"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      search_core_entities: {
        Args: {
          p_building_ids: string[]
          p_full_tenant_ids: string[]
          p_limit: number
          p_tenant_ids: string[]
          p_term: string
          p_types: string[]
        }
        Returns: Json
      }
      search_fold: { Args: { p_value: string }; Returns: string }
      search_match_ids: {
        Args: {
          p_building_ids: string[]
          p_sensitive_all: boolean
          p_sensitive_tenant_ids: string[]
          p_term: string
          p_type: string
        }
        Returns: string[]
      }
      settle_identity_ocr: {
        Args: {
          p_cost_micro_usd: number
          p_id: string
          p_input_tokens: number
          p_model: string
          p_output_tokens: number
        }
        Returns: undefined
      }
      slugify_text: { Args: { input: string }; Returns: string }
      sync_contract_services_from_building: {
        Args: { p_actor_id: string; p_building_id: string }
        Returns: {
          change_action: string
          change_id: string
        }[]
      }
      tenant_announcement_audience: {
        Args: { p_as_of: string; p_audience: Json; p_building_id: string }
        Returns: {
          has_portal_account: boolean
          room_id: string
          tenant_id: string
        }[]
      }
      tenant_announcement_residents: {
        Args: { p_as_of: string; p_building_id: string }
        Returns: {
          is_primary: boolean
          room_id: string
          tenant_id: string
        }[]
      }
      tenant_announcement_stats: {
        Args: { p_announcement_ids: string[] }
        Returns: {
          announcement_id: string
          inbox_count: number
          push_accepted_count: number
          push_device_count: number
          push_failed_count: number
          push_pending_count: number
          push_people_count: number
          push_skipped_count: number
          push_state: string
          read_count: number
          recipient_count: number
          without_account_count: number
        }[]
      }
      tenant_can_read_invoice: {
        Args: { p_as_of: string; p_invoice_id: string; p_tenant_id: string }
        Returns: boolean
      }
      tenant_has_portal_account: {
        Args: { p_tenant_id: string }
        Returns: boolean
      }
      tenant_invoice_notification_candidates: {
        Args: { p_as_of: string; p_invoice_id: string }
        Returns: {
          skip_reason: string
          tenant_id: string
        }[]
      }
      tenant_invoice_scope_contract: {
        Args: { p_as_of: string; p_tenant_id: string }
        Returns: string
      }
      tenant_is_current_resident: {
        Args: { p_as_of: string; p_building_id: string; p_tenant_id: string }
        Returns: boolean
      }
      tenant_push_delivery_send_checks: {
        Args: { p_delivery_ids: string[] }
        Returns: {
          delivery_id: string
          skip_reason: string
        }[]
      }
      tenant_push_dispatch_has_work: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      tenant_push_dispatch_tick: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      unaccent: { Args: { "": string }; Returns: string }
      unissue_billing_period_atomic: {
        Args: {
          p_actor_id: string
          p_correlation_id: string
          p_period_id: string
          p_reason: string
        }
        Returns: Json
      }
      update_billing_incidental_charge_with_audit: {
        Args: {
          p_actor_id: string
          p_amount: number
          p_billing_period_id: string
          p_charge_id: string
          p_expected_updated_at: string
          p_label: string
          p_note: string
        }
        Returns: {
          amount: number
          billing_period_id: string
          contract_id: string
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          id: string
          label: string
          note: string | null
          operation_id: string
          room_id: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "billing_incidental_charges"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      update_contract_amendment_draft: {
        Args: {
          p_actor_id: string
          p_amendment_id: string
          p_changes: Json
          p_effective_date: string
          p_expected_updated_at: string
          p_operation_id?: string
          p_public_content: string
          p_title: string
        }
        Returns: {
          after_terms: Json | null
          applied_at: string | null
          applied_by: string | null
          before_terms: Json | null
          cancellation_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          changes: NonNullable<Json>
          contract_id: string
          created_at: string
          created_by: string | null
          effective_date: string
          id: string
          public_content: string
          published_at: string | null
          published_by: string | null
          sequence_no: number
          status: string
          title: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "contract_amendments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_invoice_email_settings_with_audit: {
        Args: {
          p_actor_id: string
          p_auto_send_enabled: boolean
          p_building_id: string
          p_operation_id?: string
        }
        Returns: {
          auto_send_enabled: boolean
          building_id: string
          created_at: string
          updated_at: string
          updated_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "building_invoice_email_settings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_tenant_support_request_status_with_audit:
        | {
            Args: {
              p_actor_id: string
              p_expected_status: string
              p_request_id: string
              p_status: string
            }
            Returns: Json
          }
        | {
            Args: {
              p_actor_id: string
              p_expected_status: string
              p_expected_updated_at: string
              p_public_response: string
              p_request_id: string
              p_status: string
            }
            Returns: Json
          }
      upsert_building_invoice_profile: {
        Args: {
          p_account_holder: string
          p_account_number: string
          p_actor_id: string
          p_bank_name: string
          p_building_id: string
          p_logo_image_path?: string
          p_qr_image_path?: string
          p_remove_logo?: boolean
          p_transfer_content_template: string
        }
        Returns: Json
      }
      validate_inventory_items: { Args: { p_items: Json }; Returns: undefined }
      void_contract_document: {
        Args: { p_actor_id: string; p_document_id: string; p_reason: string }
        Returns: {
          amendment_id: string | null
          building_id: string
          contract_id: string
          created_at: string
          id: string
          issued_at: string | null
          issued_by: string | null
          last_error_code: string | null
          replaces_document_id: string | null
          sha256: string | null
          signed_at: string | null
          signed_by: string | null
          signed_date: string
          size_bytes: number | null
          snapshot: NonNullable<Json>
          status: string
          storage_path: string | null
          template_key: string
          template_version: number
          type: string
          version_no: number
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "contract_documents"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      void_invoice_with_audit: {
        Args: {
          p_actor_id: string
          p_correlation_id: string
          p_expected_updated_at: string
          p_invoice_id: string
          p_reason: string
        }
        Returns: {
          balance_amount: number
          billing_period_id: string
          contract_id: string
          created_at: string
          discount_amount: number
          due_date: string | null
          grace_period_days: number
          id: string
          invoice_code: string
          invoice_profile_snapshot: Json | null
          issued_at: string | null
          notes: string | null
          overdue_date: string | null
          paid_amount: number
          paid_at: string | null
          room_id: string
          status: string
          subtotal_amount: number
          superseded_by_invoice_id: string | null
          supersedes_invoice_id: string | null
          surcharge_amount: number
          tenant_id: string
          total_amount: number
          updated_at: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "invoices"
          isOneToOne: false
          isSetofReturn: true
        }
      }
    }
    Enums: {
      utility_type: "electricity" | "water"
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
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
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
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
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
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      utility_type: ["electricity", "water"],
    },
  },
} as const
