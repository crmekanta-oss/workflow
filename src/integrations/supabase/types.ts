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
      communication_log: {
        Row: {
          actor_name: string | null
          created_at: string
          created_by: string | null
          event_type: string | null
          id: string
          message: string | null
          order_id: string | null
        }
        Insert: {
          actor_name?: string | null
          created_at?: string
          created_by?: string | null
          event_type?: string | null
          id?: string
          message?: string | null
          order_id?: string | null
        }
        Update: {
          actor_name?: string | null
          created_at?: string
          created_by?: string | null
          event_type?: string | null
          id?: string
          message?: string | null
          order_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "communication_log_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "communication_log_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_orders: {
        Row: {
          actual_delivery_date: string | null
          courier_name: string | null
          created_at: string
          customer_name: string
          customernotes: string | null
          customisations: string | null
          delivery_notes: string | null
          delivery_status: string
          ekanta_price: number | null
          expected_delivery_date: string | null
          id: string
          imported_from: string
          last_updated: string
          order_date: string | null
          order_number: string
          payment_mode: string | null
          product_name: string
          qty: number | null
          shipped_date: string | null
          size: string | null
          source: string | null
          state: string | null
          style_name: string | null
          sync_status: string
          total_value: number
          tracking_id: string | null
          updated_by: string | null
          vendor_name: string | null
        }
        Insert: {
          actual_delivery_date?: string | null
          courier_name?: string | null
          created_at?: string
          customer_name: string
          customernotes?: string | null
          customisations?: string | null
          delivery_notes?: string | null
          delivery_status?: string
          ekanta_price?: number | null
          expected_delivery_date?: string | null
          id?: string
          imported_from?: string
          last_updated?: string
          order_date?: string | null
          order_number: string
          payment_mode?: string | null
          product_name: string
          qty?: number | null
          shipped_date?: string | null
          size?: string | null
          source?: string | null
          state?: string | null
          style_name?: string | null
          sync_status?: string
          total_value?: number
          tracking_id?: string | null
          updated_by?: string | null
          vendor_name?: string | null
        }
        Update: {
          actual_delivery_date?: string | null
          courier_name?: string | null
          created_at?: string
          customer_name?: string
          customernotes?: string | null
          customisations?: string | null
          delivery_notes?: string | null
          delivery_status?: string
          ekanta_price?: number | null
          expected_delivery_date?: string | null
          id?: string
          imported_from?: string
          last_updated?: string
          order_date?: string | null
          order_number?: string
          payment_mode?: string | null
          product_name?: string
          qty?: number | null
          shipped_date?: string | null
          size?: string | null
          source?: string | null
          state?: string | null
          style_name?: string | null
          sync_status?: string
          total_value?: number
          tracking_id?: string | null
          updated_by?: string | null
          vendor_name?: string | null
        }
        Relationships: []
      }
      delivery_status_log: {
        Row: {
          actual_delivery_date: string | null
          changed_at: string
          changed_by: string | null
          expected_delivery_date: string | null
          id: string
          new_status: string | null
          notes: string | null
          old_status: string | null
          order_id: string | null
          order_number: string | null
        }
        Insert: {
          actual_delivery_date?: string | null
          changed_at?: string
          changed_by?: string | null
          expected_delivery_date?: string | null
          id?: string
          new_status?: string | null
          notes?: string | null
          old_status?: string | null
          order_id?: string | null
          order_number?: string | null
        }
        Update: {
          actual_delivery_date?: string | null
          changed_at?: string
          changed_by?: string | null
          expected_delivery_date?: string | null
          id?: string
          new_status?: string | null
          notes?: string | null
          old_status?: string | null
          order_id?: string | null
          order_number?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "delivery_status_log_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "delivery_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      holds: {
        Row: {
          id: string
          notes: string | null
          order_id: string | null
          raised_at: string
          raised_by: string | null
          reason: string | null
          resolution_notes: string | null
          resolved_at: string | null
          resolved_by: string | null
          responsible_team: string | null
        }
        Insert: {
          id?: string
          notes?: string | null
          order_id?: string | null
          raised_at?: string
          raised_by?: string | null
          reason?: string | null
          resolution_notes?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          responsible_team?: string | null
        }
        Update: {
          id?: string
          notes?: string | null
          order_id?: string | null
          raised_at?: string
          raised_by?: string | null
          reason?: string | null
          resolution_notes?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          responsible_team?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "holds_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          created_at: string
          id: string
          message: string
          order_id: string | null
          read: boolean
          type: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          message: string
          order_id?: string | null
          read?: boolean
          type: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: string
          order_id?: string | null
          read?: boolean
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      orders: {
        Row: {
          alteration_attempts: number
          carrier: string | null
          created_at: string
          current_status: Database["public"]["Enums"]["order_status"]
          customer_address: string | null
          customer_name: string | null
          customer_notes: string | null
          customisation: string | null
          execution: Database["public"]["Enums"]["execution_mode"] | null
          hold_active: boolean
          id: string
          imported_at: string | null
          imported_by: string | null
          notes: string | null
          order_date: string | null
          order_no: string | null
          original_order_no: string | null
          payment_mode: string | null
          pod: Database["public"]["Enums"]["pod_type"] | null
          priority: Database["public"]["Enums"]["order_priority"]
          product_name: string | null
          qc_attempts: number
          qr_code: string | null
          qty: number
          shipped_by: string | null
          shipped_date: string | null
          size: string | null
          sla_deadline: string | null
          sla_status: string | null
          source: string | null
          state: string | null
          status_changed_at: string
          style_id: string | null
          sub_category_id: string | null
          suffix: string | null
          tailor_price: number | null
          total_value: number | null
          tracking_number: string | null
          updated_at: string
          vendor_id: string | null
          worker_assigned: string | null
        }
        Insert: {
          alteration_attempts?: number
          carrier?: string | null
          created_at?: string
          current_status?: Database["public"]["Enums"]["order_status"]
          customer_address?: string | null
          customer_name?: string | null
          customer_notes?: string | null
          customisation?: string | null
          execution?: Database["public"]["Enums"]["execution_mode"] | null
          hold_active?: boolean
          id?: string
          imported_at?: string | null
          imported_by?: string | null
          notes?: string | null
          order_date?: string | null
          order_no?: string | null
          original_order_no?: string | null
          payment_mode?: string | null
          pod?: Database["public"]["Enums"]["pod_type"] | null
          priority?: Database["public"]["Enums"]["order_priority"]
          product_name?: string | null
          qc_attempts?: number
          qr_code?: string | null
          qty?: number
          shipped_by?: string | null
          shipped_date?: string | null
          size?: string | null
          sla_deadline?: string | null
          sla_status?: string | null
          source?: string | null
          state?: string | null
          status_changed_at?: string
          style_id?: string | null
          sub_category_id?: string | null
          suffix?: string | null
          tailor_price?: number | null
          total_value?: number | null
          tracking_number?: string | null
          updated_at?: string
          vendor_id?: string | null
          worker_assigned?: string | null
        }
        Update: {
          alteration_attempts?: number
          carrier?: string | null
          created_at?: string
          current_status?: Database["public"]["Enums"]["order_status"]
          customer_address?: string | null
          customer_name?: string | null
          customer_notes?: string | null
          customisation?: string | null
          execution?: Database["public"]["Enums"]["execution_mode"] | null
          hold_active?: boolean
          id?: string
          imported_at?: string | null
          imported_by?: string | null
          notes?: string | null
          order_date?: string | null
          order_no?: string | null
          original_order_no?: string | null
          payment_mode?: string | null
          pod?: Database["public"]["Enums"]["pod_type"] | null
          priority?: Database["public"]["Enums"]["order_priority"]
          product_name?: string | null
          qc_attempts?: number
          qr_code?: string | null
          qty?: number
          shipped_by?: string | null
          shipped_date?: string | null
          size?: string | null
          sla_deadline?: string | null
          sla_status?: string | null
          source?: string | null
          state?: string | null
          status_changed_at?: string
          style_id?: string | null
          sub_category_id?: string | null
          suffix?: string | null
          tailor_price?: number | null
          total_value?: number | null
          tracking_number?: string | null
          updated_at?: string
          vendor_id?: string | null
          worker_assigned?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      outsource_partners: {
        Row: {
          active: boolean
          address: string | null
          contact_person: string | null
          coordinator_id: string | null
          created_at: string
          email: string | null
          id: string
          name: string
          notes: string | null
          phone: string | null
          type: Database["public"]["Enums"]["partner_type"]
          updated_at: string
        }
        Insert: {
          active?: boolean
          address?: string | null
          contact_person?: string | null
          coordinator_id?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name: string
          notes?: string | null
          phone?: string | null
          type?: Database["public"]["Enums"]["partner_type"]
          updated_at?: string
        }
        Update: {
          active?: boolean
          address?: string | null
          contact_person?: string | null
          coordinator_id?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          notes?: string | null
          phone?: string | null
          type?: Database["public"]["Enums"]["partner_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "outsource_partners_coordinator_id_fkey"
            columns: ["coordinator_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id"]
          },
        ]
      }
      product_name_mappings: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          mapped_by: string | null
          raw_product_name: string
          style_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          mapped_by?: string | null
          raw_product_name: string
          style_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          mapped_by?: string | null
          raw_product_name?: string
          style_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_name_mappings_style_id_fkey"
            columns: ["style_id"]
            isOneToOne: false
            referencedRelation: "styles"
            referencedColumns: ["id"]
          },
        ]
      }
      production_log: {
        Row: {
          completed_at: string | null
          created_at: string
          duration_minutes: number | null
          id: string
          notes: string | null
          order_id: string | null
          stage: string | null
          started_at: string | null
          status: string | null
          worker_id: string | null
        }
        Insert: {
          completed_at?: string | null
          created_at?: string
          duration_minutes?: number | null
          id?: string
          notes?: string | null
          order_id?: string | null
          stage?: string | null
          started_at?: string | null
          status?: string | null
          worker_id?: string | null
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          duration_minutes?: number | null
          id?: string
          notes?: string | null
          order_id?: string | null
          stage?: string | null
          started_at?: string | null
          status?: string | null
          worker_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "production_log_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_log_worker_id_fkey"
            columns: ["worker_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          created_by: string | null
          email: string | null
          first_login: boolean
          full_name: string | null
          id: string
          is_active: boolean
          last_login_at: string | null
          screen_permissions: Json
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          email?: string | null
          first_login?: boolean
          full_name?: string | null
          id: string
          is_active?: boolean
          last_login_at?: string | null
          screen_permissions?: Json
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          email?: string | null
          first_login?: boolean
          full_name?: string | null
          id?: string
          is_active?: boolean
          last_login_at?: string | null
          screen_permissions?: Json
          updated_at?: string
        }
        Relationships: []
      }
      qc_results: {
        Row: {
          attempt_number: number
          checklist_responses: Json | null
          created_at: string
          id: string
          inspected_at: string
          inspected_by: string | null
          notes: string | null
          order_id: string | null
          result: string | null
          worker_id: string | null
        }
        Insert: {
          attempt_number?: number
          checklist_responses?: Json | null
          created_at?: string
          id?: string
          inspected_at?: string
          inspected_by?: string | null
          notes?: string | null
          order_id?: string | null
          result?: string | null
          worker_id?: string | null
        }
        Update: {
          attempt_number?: number
          checklist_responses?: Json | null
          created_at?: string
          id?: string
          inspected_at?: string
          inspected_by?: string | null
          notes?: string | null
          order_id?: string | null
          result?: string | null
          worker_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "qc_results_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "qc_results_worker_id_fkey"
            columns: ["worker_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id"]
          },
        ]
      }
      ready_stock: {
        Row: {
          condition: string | null
          id: string
          location: string | null
          min_stock: number
          qty: number
          reserved_qty: number
          size: string | null
          style_id: string | null
          type: string | null
          updated_at: string
        }
        Insert: {
          condition?: string | null
          id?: string
          location?: string | null
          min_stock?: number
          qty?: number
          reserved_qty?: number
          size?: string | null
          style_id?: string | null
          type?: string | null
          updated_at?: string
        }
        Update: {
          condition?: string | null
          id?: string
          location?: string | null
          min_stock?: number
          qty?: number
          reserved_qty?: number
          size?: string | null
          style_id?: string | null
          type?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ready_stock_style_id_fkey"
            columns: ["style_id"]
            isOneToOne: false
            referencedRelation: "styles"
            referencedColumns: ["id"]
          },
        ]
      }
      ready_stock_inventory: {
        Row: {
          added_at: string
          added_by: string | null
          condition: string
          id: string
          inspected_at: string | null
          inspected_by: string | null
          notes: string | null
          order_id: string | null
          order_number: string | null
          reserved_at: string | null
          series: number
          size: string
          sku: string | null
          source: string | null
          status: string
          stock_type: string
          style_id: string | null
          style_name: string | null
          unique_code: string
          updated_at: string
          used_at: string | null
          used_by: string | null
          written_off_reason: string | null
        }
        Insert: {
          added_at?: string
          added_by?: string | null
          condition?: string
          id?: string
          inspected_at?: string | null
          inspected_by?: string | null
          notes?: string | null
          order_id?: string | null
          order_number?: string | null
          reserved_at?: string | null
          series: number
          size: string
          sku?: string | null
          source?: string | null
          status?: string
          stock_type: string
          style_id?: string | null
          style_name?: string | null
          unique_code: string
          updated_at?: string
          used_at?: string | null
          used_by?: string | null
          written_off_reason?: string | null
        }
        Update: {
          added_at?: string
          added_by?: string | null
          condition?: string
          id?: string
          inspected_at?: string | null
          inspected_by?: string | null
          notes?: string | null
          order_id?: string | null
          order_number?: string | null
          reserved_at?: string | null
          series?: number
          size?: string
          sku?: string | null
          source?: string | null
          status?: string
          stock_type?: string
          style_id?: string | null
          style_name?: string | null
          unique_code?: string
          updated_at?: string
          used_at?: string | null
          used_by?: string | null
          written_off_reason?: string | null
        }
        Relationships: []
      }
      ready_stock_log: {
        Row: {
          action: string
          id: string
          inventory_id: string | null
          notes: string | null
          order_id: string | null
          order_number: string | null
          performed_at: string
          performed_by: string | null
          performed_by_id: string | null
          unique_code: string
        }
        Insert: {
          action: string
          id?: string
          inventory_id?: string | null
          notes?: string | null
          order_id?: string | null
          order_number?: string | null
          performed_at?: string
          performed_by?: string | null
          performed_by_id?: string | null
          unique_code: string
        }
        Update: {
          action?: string
          id?: string
          inventory_id?: string | null
          notes?: string | null
          order_id?: string | null
          order_number?: string | null
          performed_at?: string
          performed_by?: string | null
          performed_by_id?: string | null
          unique_code?: string
        }
        Relationships: []
      }
      returns_log: {
        Row: {
          created_at: string
          disposition_type: string | null
          id: string
          inspected_at: string | null
          inspected_by: string | null
          inspected_by_name: string | null
          logged_by: string | null
          logged_by_name: string | null
          notes: string | null
          order_id: string | null
          order_no: string | null
          resulting_movement_id: string | null
          return_reason: string
          size: string | null
          status: string
          style_id: string | null
          write_off_reason: string | null
        }
        Insert: {
          created_at?: string
          disposition_type?: string | null
          id?: string
          inspected_at?: string | null
          inspected_by?: string | null
          inspected_by_name?: string | null
          logged_by?: string | null
          logged_by_name?: string | null
          notes?: string | null
          order_id?: string | null
          order_no?: string | null
          resulting_movement_id?: string | null
          return_reason: string
          size?: string | null
          status?: string
          style_id?: string | null
          write_off_reason?: string | null
        }
        Update: {
          created_at?: string
          disposition_type?: string | null
          id?: string
          inspected_at?: string | null
          inspected_by?: string | null
          inspected_by_name?: string | null
          logged_by?: string | null
          logged_by_name?: string | null
          notes?: string | null
          order_id?: string | null
          order_no?: string | null
          resulting_movement_id?: string | null
          return_reason?: string
          size?: string | null
          status?: string
          style_id?: string | null
          write_off_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "returns_log_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "returns_log_resulting_movement_id_fkey"
            columns: ["resulting_movement_id"]
            isOneToOne: false
            referencedRelation: "stock_movements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "returns_log_style_id_fkey"
            columns: ["style_id"]
            isOneToOne: false
            referencedRelation: "styles"
            referencedColumns: ["id"]
          },
        ]
      }
      shipping_carriers: {
        Row: {
          active: boolean
          created_at: string
          default_pod: string | null
          id: string
          name: string
          sort_order: number
          tracking_url_template: string | null
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          default_pod?: string | null
          id?: string
          name: string
          sort_order?: number
          tracking_url_template?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          default_pod?: string | null
          id?: string
          name?: string
          sort_order?: number
          tracking_url_template?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      stock_movements: {
        Row: {
          actor_name: string | null
          created_at: string
          created_by: string | null
          id: string
          notes: string | null
          order_id: string | null
          qty_change: number
          ready_stock_id: string | null
          reason: string | null
          size: string | null
          source: string | null
          stock_type: string | null
          style_id: string | null
          type: string
        }
        Insert: {
          actor_name?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          order_id?: string | null
          qty_change: number
          ready_stock_id?: string | null
          reason?: string | null
          size?: string | null
          source?: string | null
          stock_type?: string | null
          style_id?: string | null
          type: string
        }
        Update: {
          actor_name?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          order_id?: string | null
          qty_change?: number
          ready_stock_id?: string | null
          reason?: string | null
          size?: string | null
          source?: string | null
          stock_type?: string | null
          style_id?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_ready_stock_id_fkey"
            columns: ["ready_stock_id"]
            isOneToOne: false
            referencedRelation: "ready_stock"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_style_id_fkey"
            columns: ["style_id"]
            isOneToOne: false
            referencedRelation: "styles"
            referencedColumns: ["id"]
          },
        ]
      }
      style_bom: {
        Row: {
          created_at: string
          fabric_name: string
          id: string
          qty_per_piece: number
          size: string
          style_id: string
        }
        Insert: {
          created_at?: string
          fabric_name: string
          id?: string
          qty_per_piece?: number
          size: string
          style_id: string
        }
        Update: {
          created_at?: string
          fabric_name?: string
          id?: string
          qty_per_piece?: number
          size?: string
          style_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "style_bom_style_id_fkey"
            columns: ["style_id"]
            isOneToOne: false
            referencedRelation: "styles"
            referencedColumns: ["id"]
          },
        ]
      }
      style_imports: {
        Row: {
          bom_rows_imported: number
          created_at: string
          errors_count: number
          id: string
          report: Json
          styles_imported: number
          uploaded_by: string | null
          uploaded_by_name: string | null
        }
        Insert: {
          bom_rows_imported?: number
          created_at?: string
          errors_count?: number
          id?: string
          report?: Json
          styles_imported?: number
          uploaded_by?: string | null
          uploaded_by_name?: string | null
        }
        Update: {
          bom_rows_imported?: number
          created_at?: string
          errors_count?: number
          id?: string
          report?: Json
          styles_imported?: number
          uploaded_by?: string | null
          uploaded_by_name?: string | null
        }
        Relationships: []
      }
      style_measurements: {
        Row: {
          body_part: string
          created_at: string
          id: string
          size: string
          sort_order: number
          style_id: string
          tolerance_cm: number | null
          value_cm: number | null
        }
        Insert: {
          body_part: string
          created_at?: string
          id?: string
          size: string
          sort_order?: number
          style_id: string
          tolerance_cm?: number | null
          value_cm?: number | null
        }
        Update: {
          body_part?: string
          created_at?: string
          id?: string
          size?: string
          sort_order?: number
          style_id?: string
          tolerance_cm?: number | null
          value_cm?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "style_measurements_style_id_fkey"
            columns: ["style_id"]
            isOneToOne: false
            referencedRelation: "styles"
            referencedColumns: ["id"]
          },
        ]
      }
      style_qc_checklist: {
        Row: {
          created_at: string
          id: string
          item_text: string
          sort_order: number
          style_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          item_text: string
          sort_order?: number
          style_id: string
        }
        Update: {
          created_at?: string
          id?: string
          item_text?: string
          sort_order?: number
          style_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "style_qc_checklist_style_id_fkey"
            columns: ["style_id"]
            isOneToOne: false
            referencedRelation: "styles"
            referencedColumns: ["id"]
          },
        ]
      }
      style_semi_stitch_rules: {
        Row: {
          can_fulfil_sizes: Json
          created_at: string
          id: string
          semi_stitch_size: string
          style_id: string
          sub_type: string | null
        }
        Insert: {
          can_fulfil_sizes?: Json
          created_at?: string
          id?: string
          semi_stitch_size: string
          style_id: string
          sub_type?: string | null
        }
        Update: {
          can_fulfil_sizes?: Json
          created_at?: string
          id?: string
          semi_stitch_size?: string
          style_id?: string
          sub_type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "style_semi_stitch_rules_style_id_fkey"
            columns: ["style_id"]
            isOneToOne: false
            referencedRelation: "styles"
            referencedColumns: ["id"]
          },
        ]
      }
      style_sub_categories: {
        Row: {
          created_at: string
          id: string
          style_id: string
          sub_category_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          style_id: string
          sub_category_id: string
        }
        Update: {
          created_at?: string
          id?: string
          style_id?: string
          sub_category_id?: string
        }
        Relationships: []
      }
      styles: {
        Row: {
          active: boolean
          category: Database["public"]["Enums"]["style_category"]
          created_at: string
          id: string
          name: string
          sku: string | null
          style_code: string
          sub_products: Json
          tailor_price: number | null
          updated_at: string
        }
        Insert: {
          active?: boolean
          category?: Database["public"]["Enums"]["style_category"]
          created_at?: string
          id?: string
          name: string
          sku?: string | null
          style_code: string
          sub_products?: Json
          tailor_price?: number | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          category?: Database["public"]["Enums"]["style_category"]
          created_at?: string
          id?: string
          name?: string
          sku?: string | null
          style_code?: string
          sub_products?: Json
          tailor_price?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      sub_categories: {
        Row: {
          active: boolean
          created_at: string
          description: string | null
          id: string
          name: string
          qc_checklist: Json
          tailor_price: number
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          description?: string | null
          id?: string
          name: string
          qc_checklist?: Json
          tailor_price?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          qc_checklist?: Json
          tailor_price?: number
          updated_at?: string
        }
        Relationships: []
      }
      system_settings: {
        Row: {
          id: string
          key: string
          updated_at: string
          value: Json
        }
        Insert: {
          id?: string
          key: string
          updated_at?: string
          value: Json
        }
        Update: {
          id?: string
          key?: string
          updated_at?: string
          value?: Json
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      vendors: {
        Row: {
          active: boolean
          address: string | null
          contact_person: string | null
          created_at: string
          email: string | null
          id: string
          name: string
          phone: string | null
          prefix: string
          sla_days: number
          updated_at: string
        }
        Insert: {
          active?: boolean
          address?: string | null
          contact_person?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name: string
          phone?: string | null
          prefix: string
          sla_days?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          address?: string | null
          contact_person?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          phone?: string | null
          prefix?: string
          sla_days?: number
          updated_at?: string
        }
        Relationships: []
      }
      workers: {
        Row: {
          active: boolean
          created_at: string
          id: string
          joined_date: string
          login_email: string | null
          name: string
          role: Database["public"]["Enums"]["app_role"]
          updated_at: string
          user_id: string | null
          worker_code: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          joined_date?: string
          login_email?: string | null
          name: string
          role: Database["public"]["Enums"]["app_role"]
          updated_at?: string
          user_id?: string | null
          worker_code: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          joined_date?: string
          login_email?: string | null
          name?: string
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
          user_id?: string | null
          worker_code?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      current_worker_id: { Args: never; Returns: string }
      get_order_pii: {
        Args: { _order_id: string }
        Returns: {
          customer_address: string
          customer_name: string
          tracking_number: string
        }[]
      }
      get_user_roles: {
        Args: { _user_id: string }
        Returns: Database["public"]["Enums"]["app_role"][]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_super_admin: { Args: { _user_id: string }; Returns: boolean }
      next_ready_stock_series: {
        Args: {
          _count?: number
          _size: string
          _stock_type: string
          _style_id: string
        }
        Returns: number
      }
    }
    Enums: {
      app_role:
        | "admin"
        | "order_noting"
        | "fabric_cutting"
        | "production_manager"
        | "pattern_cutter"
        | "tailor"
        | "qc"
        | "finishing_packing"
        | "ready_stock_manager"
        | "super_admin"
        | "finishing"
        | "dispatch"
        | "warehouse"
        | "view_only"
      execution_mode:
        | "chennai_mto"
        | "semi_stitch_ready_stock"
        | "fully_stitched_ready_stock"
        | "outsource_unit"
        | "buy_sell_partner"
      order_priority: "urgent" | "high" | "normal"
      order_status:
        | "pending_review"
        | "order_pasted"
        | "fabric_issued"
        | "cutting"
        | "pattern"
        | "stitching"
        | "product_received"
        | "qc"
        | "finishing_packing"
        | "dispatched"
        | "delivered"
        | "on_hold"
        | "cancelled"
        | "packed_ready"
        | "alteration"
        | "finishing_done_awaiting_siblings"
        | "pending_vendor_shipment"
      partner_type: "outsource_unit" | "buy_sell_partner"
      pod_type: "TN" | "IND" | "INTL_UPS" | "INTL_ARAMEX" | "UNRESOLVED"
      style_category: "women" | "men" | "kids-girls" | "kids-boys"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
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
      app_role: [
        "admin",
        "order_noting",
        "fabric_cutting",
        "production_manager",
        "pattern_cutter",
        "tailor",
        "qc",
        "finishing_packing",
        "ready_stock_manager",
        "super_admin",
        "finishing",
        "dispatch",
        "warehouse",
        "view_only",
      ],
      execution_mode: [
        "chennai_mto",
        "semi_stitch_ready_stock",
        "fully_stitched_ready_stock",
        "outsource_unit",
        "buy_sell_partner",
      ],
      order_priority: ["urgent", "high", "normal"],
      order_status: [
        "pending_review",
        "order_pasted",
        "fabric_issued",
        "cutting",
        "pattern",
        "stitching",
        "product_received",
        "qc",
        "finishing_packing",
        "dispatched",
        "delivered",
        "on_hold",
        "cancelled",
        "packed_ready",
        "alteration",
        "finishing_done_awaiting_siblings",
        "pending_vendor_shipment",
      ],
      partner_type: ["outsource_unit", "buy_sell_partner"],
      pod_type: ["TN", "IND", "INTL_UPS", "INTL_ARAMEX", "UNRESOLVED"],
      style_category: ["women", "men", "kids-girls", "kids-boys"],
    },
  },
} as const
