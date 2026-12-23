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
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      bookings: {
        Row: {
          created_at: string
          event_id: string
          id: string
          price: NonNullable<Json>
          qty: number
          section_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id: string
          id: string
          price: NonNullable<Json>
          qty: number
          section_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          event_id?: string
          id?: string
          price?: NonNullable<Json>
          qty?: number
          section_id?: string
          user_id?: string
        }
        Relationships: []
      }
      chat_reads: {
        Row: {
          last_read_at: string
          thread: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          last_read_at?: string
          thread: string
          user_id: string
        }
        Update: {
          last_read_at?: string
          thread?: string
          user_id?: string
        }
        Relationships: []
      }
      community_handles: {
        Row: {
          created_at: string
          handle: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          handle: string
          user_id: string
        }
        Update: {
          created_at?: string
          handle?: string
          user_id?: string
        }
        Relationships: []
      }
      community_profiles: {
        Row: {
          budget: string | null
          interests: string[]
          languages: string[]
          share: boolean
          updated_at: string
          upi_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          budget?: string | null
          interests?: string[]
          languages?: string[]
          share?: boolean
          updated_at?: string
          upi_id?: string | null
          user_id: string
        }
        Update: {
          budget?: string | null
          interests?: string[]
          languages?: string[]
          share?: boolean
          updated_at?: string
          upi_id?: string | null
          user_id?: string
        }
        Relationships: []
      }
      community_reports: {
        Row: {
          created_at: string
          id: number
          message_id: number | null
          plan_id: string | null
          reason: string
          reporter: string
          target_user: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          message_id?: number | null
          plan_id?: string | null
          reason: string
          reporter: string
          target_user?: string | null
        }
        Update: {
          created_at?: string
          id?: never
          message_id?: number | null
          plan_id?: string | null
          reason?: string
          reporter?: string
          target_user?: string | null
        }
        Relationships: []
      }
      friendships: {
        Row: {
          created_at: string
          id: number
          requested_by: string
          responded_at: string | null
          status: string
          user_a: string
          user_b: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          requested_by: string
          responded_at?: string | null
          status?: string
          user_a: string
          user_b: string
        }
        Update: {
          created_at?: string
          id?: never
          requested_by?: string
          responded_at?: string | null
          status?: string
          user_a?: string
          user_b?: string
        }
        Relationships: []
      }
      gift_vouchers: {
        Row: {
          amount: number
          balance: number
          code: string
          created_at: string
          message: string
          order_id: string
          recipient: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          balance: number
          code: string
          created_at?: string
          message?: string
          order_id: string
          recipient?: string
          user_id: string
        }
        Update: {
          amount?: number
          balance?: number
          code?: string
          created_at?: string
          message?: string
          order_id?: string
          recipient?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "gift_vouchers_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      home_checkins: {
        Row: {
          created_at: string
          from_user: string
          id: number
          plan_id: string
          read_at: string | null
          to_user: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          from_user: string
          id?: never
          plan_id: string
          read_at?: string | null
          to_user: string
        }
        Update: {
          created_at?: string
          from_user?: string
          id?: never
          plan_id?: string
          read_at?: string | null
          to_user?: string
        }
        Relationships: [
          {
            foreignKeyName: "home_checkins_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          body: string
          created_at: string
          dm_key: string | null
          id: number
          plan_id: string | null
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          dm_key?: string | null
          id?: never
          plan_id?: string | null
          sender_id: string
        }
        Update: {
          body?: string
          created_at?: string
          dm_key?: string | null
          id?: never
          plan_id?: string | null
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      order_seats: {
        Row: {
          order_id: string
          seat: string
          show_key: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          order_id: string
          seat: string
          show_key: string
          user_id: string
        }
        Update: {
          order_id?: string
          seat?: string
          show_key?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_seats_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          benefits: string[]
          cancelled_at: string | null
          city: string | null
          coupon: string | null
          created_at: string
          details: NonNullable<Json>
          discount: number
          event_key: string | null
          fees: number
          gift_applied: number
          gift_code: string | null
          id: string
          idem_key: string
          kind: string
          lines: NonNullable<Json>
          listing_id: string
          qty: number
          redeemed_at: string | null
          refund_amount: number | null
          refund_ref: string | null
          starts_at: string | null
          status: string
          subtotal: number
          title: string
          total: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          benefits?: string[]
          cancelled_at?: string | null
          city?: string | null
          coupon?: string | null
          created_at?: string
          details?: NonNullable<Json>
          discount?: number
          event_key?: string | null
          fees?: number
          gift_applied?: number
          gift_code?: string | null
          id: string
          idem_key: string
          kind: string
          lines?: NonNullable<Json>
          listing_id: string
          qty?: number
          redeemed_at?: string | null
          refund_amount?: number | null
          refund_ref?: string | null
          starts_at?: string | null
          status?: string
          subtotal: number
          title: string
          total: number
          user_id: string
        }
        Update: {
          benefits?: string[]
          cancelled_at?: string | null
          city?: string | null
          coupon?: string | null
          created_at?: string
          details?: NonNullable<Json>
          discount?: number
          event_key?: string | null
          fees?: number
          gift_applied?: number
          gift_code?: string | null
          id?: string
          idem_key?: string
          kind?: string
          lines?: NonNullable<Json>
          listing_id?: string
          qty?: number
          redeemed_at?: string | null
          refund_amount?: number | null
          refund_ref?: string | null
          starts_at?: string | null
          status?: string
          subtotal?: number
          title?: string
          total?: number
          user_id?: string
        }
        Relationships: []
      }
      pass_events: {
        Row: {
          amount: number | null
          created_at: string
          id: number
          kind: string
          pass_id: string
          ref: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          created_at?: string
          id?: never
          kind: string
          pass_id: string
          ref?: string | null
          user_id: string
        }
        Update: {
          amount?: number | null
          created_at?: string
          id?: never
          kind?: string
          pass_id?: string
          ref?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pass_events_pass_id_fkey"
            columns: ["pass_id"]
            isOneToOne: false
            referencedRelation: "passes"
            referencedColumns: ["id"]
          },
        ]
      }
      passes: {
        Row: {
          booking_id: string
          created_at: string
          event_id: string
          face_price: number
          id: string
          listed_at: string | null
          refund_amount: number | null
          refund_method: string | null
          refund_ref: string | null
          refunded_at: string | null
          seat: string
          section_id: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          booking_id: string
          created_at?: string
          event_id: string
          face_price: number
          id: string
          listed_at?: string | null
          refund_amount?: number | null
          refund_method?: string | null
          refund_ref?: string | null
          refunded_at?: string | null
          seat: string
          section_id: string
          status?: string
          user_id: string
        }
        Update: {
          booking_id?: string
          created_at?: string
          event_id?: string
          face_price?: number
          id?: string
          listed_at?: string | null
          refund_amount?: number | null
          refund_method?: string | null
          refund_ref?: string | null
          refunded_at?: string | null
          seat?: string
          section_id?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "passes_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_expenses: {
        Row: {
          amount_paise: number
          category: string
          created_at: string
          created_by: string
          id: string
          label: string
          participants: string[]
          payer: string
          plan_id: string
          removed_at: string | null
          shares: number[]
        }
        ComputedFields: never
        Insert: {
          amount_paise: number
          category: string
          created_at?: string
          created_by: string
          id?: string
          label: string
          participants: string[]
          payer: string
          plan_id: string
          removed_at?: string | null
          shares: number[]
        }
        Update: {
          amount_paise?: number
          category?: string
          created_at?: string
          created_by?: string
          id?: string
          label?: string
          participants?: string[]
          payer?: string
          plan_id?: string
          removed_at?: string | null
          shares?: number[]
        }
        Relationships: [
          {
            foreignKeyName: "plan_expenses_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_members: {
        Row: {
          created_at: string
          decided_at: string | null
          note: string
          plan_id: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          note?: string
          plan_id: string
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          note?: string
          plan_id?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "plan_members_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_poll_options: {
        Row: {
          id: number
          label: string
          listing_id: string | null
          poll_id: string
          position: number
          starts_at: string | null
        }
        ComputedFields: never
        Insert: {
          id?: never
          label: string
          listing_id?: string | null
          poll_id: string
          position?: number
          starts_at?: string | null
        }
        Update: {
          id?: never
          label?: string
          listing_id?: string | null
          poll_id?: string
          position?: number
          starts_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "plan_poll_options_poll_id_fkey"
            columns: ["poll_id"]
            isOneToOne: false
            referencedRelation: "plan_polls"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_poll_votes: {
        Row: {
          option_id: number
          poll_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          option_id: number
          poll_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          option_id?: number
          poll_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "plan_poll_votes_option_id_fkey"
            columns: ["option_id"]
            isOneToOne: false
            referencedRelation: "plan_poll_options"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plan_poll_votes_poll_id_fkey"
            columns: ["poll_id"]
            isOneToOne: false
            referencedRelation: "plan_polls"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_polls: {
        Row: {
          applied_at: string | null
          closed_at: string | null
          created_at: string
          created_by: string
          id: string
          kind: string
          plan_id: string
          question: string
          status: string
          winner_option: number | null
        }
        ComputedFields: never
        Insert: {
          applied_at?: string | null
          closed_at?: string | null
          created_at?: string
          created_by: string
          id?: string
          kind: string
          plan_id: string
          question: string
          status?: string
          winner_option?: number | null
        }
        Update: {
          applied_at?: string | null
          closed_at?: string | null
          created_at?: string
          created_by?: string
          id?: string
          kind?: string
          plan_id?: string
          question?: string
          status?: string
          winner_option?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "plan_polls_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_settlements: {
        Row: {
          amount_paise: number
          created_at: string
          decided_at: string | null
          from_user: string
          id: string
          plan_id: string
          status: string
          to_user: string
        }
        ComputedFields: never
        Insert: {
          amount_paise: number
          created_at?: string
          decided_at?: string | null
          from_user: string
          id?: string
          plan_id: string
          status?: string
          to_user: string
        }
        Update: {
          amount_paise?: number
          created_at?: string
          decided_at?: string | null
          from_user?: string
          id?: string
          plan_id?: string
          status?: string
          to_user?: string
        }
        Relationships: [
          {
            foreignKeyName: "plan_settlements_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      plans: {
        Row: {
          city: string
          created_at: string
          description: string
          host_id: string
          id: string
          listing_id: string | null
          meetup: string
          spots: number
          starts_at: string
          status: string
          title: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          city: string
          created_at?: string
          description?: string
          host_id: string
          id?: string
          listing_id?: string | null
          meetup?: string
          spots: number
          starts_at: string
          status?: string
          title: string
          visibility?: string
        }
        Update: {
          city?: string
          created_at?: string
          description?: string
          host_id?: string
          id?: string
          listing_id?: string | null
          meetup?: string
          spots?: number
          starts_at?: string
          status?: string
          title?: string
          visibility?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string
          id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name: string
          id: string
        }
        Update: {
          created_at?: string
          display_name?: string
          id?: string
        }
        Relationships: []
      }
      reviews: {
        Row: {
          body: string
          created_at: string
          listing_id: string
          rating: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          created_at?: string
          listing_id: string
          rating: number
          updated_at?: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          listing_id?: string
          rating?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      saved_items: {
        Row: {
          created_at: string
          listing_id: string
          remind: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          listing_id: string
          remind?: boolean
          user_id: string
        }
        Update: {
          created_at?: string
          listing_id?: string
          remind?: boolean
          user_id?: string
        }
        Relationships: []
      }
      solo_optins: {
        Row: {
          created_at: string
          listing_id: string
          occurrence: string
          slot: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          listing_id: string
          occurrence: string
          slot?: string
          user_id: string
        }
        Update: {
          created_at?: string
          listing_id?: string
          occurrence?: string
          slot?: string
          user_id?: string
        }
        Relationships: []
      }
      support_requests: {
        Row: {
          created_at: string
          id: number
          message: string
          order_id: string | null
          topic: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          message: string
          order_id?: string | null
          topic: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: never
          message?: string
          order_id?: string | null
          topic?: string
          user_id?: string
        }
        Relationships: []
      }
      trip_preferences: {
        Row: {
          area_id: string
          dest_id: string | null
          dest_type: string | null
          event_id: string
          group_size: number
          manual_min: number
          meetup_id: string
          mode: string
          overrun_min: number
          security_min: number
          start_id: string
          step_free: boolean
          ticket_pickup: boolean
          traffic: string
          travel_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          area_id: string
          dest_id?: string | null
          dest_type?: string | null
          event_id: string
          group_size: number
          manual_min: number
          meetup_id: string
          mode: string
          overrun_min: number
          security_min: number
          start_id: string
          step_free?: boolean
          ticket_pickup?: boolean
          traffic: string
          travel_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          area_id?: string
          dest_id?: string | null
          dest_type?: string | null
          event_id?: string
          group_size?: number
          manual_min?: number
          meetup_id?: string
          mode?: string
          overrun_min?: number
          security_min?: number
          start_id?: string
          step_free?: boolean
          ticket_pickup?: boolean
          traffic?: string
          travel_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_blocks: {
        Row: {
          blocked: string
          blocker: string
          created_at: string
        }
        ComputedFields: never
        Insert: {
          blocked: string
          blocker: string
          created_at?: string
        }
        Update: {
          blocked?: string
          blocker?: string
          created_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      add_plan_expense: {
        Args: {
          p_amount: number
          p_category: string
          p_label: string
          p_participants: string[]
          p_payer: string
          p_plan: string
          p_shares: number[]
          p_user: string
        }
        Returns: string
      }
      apply_poll_time: {
        Args: { p_host: string; p_poll: string }
        Returns: string
      }
      approve_plan_request: {
        Args: { p_host: string; p_plan: string; p_user: string }
        Returns: string
      }
      book_tickets: {
        Args: {
          p_event: string
          p_face: number
          p_price: Json
          p_qty: number
          p_section: string
          p_user: string
        }
        Returns: Json
      }
      cancel_order: {
        Args: {
          p_gift_restore: number
          p_order: string
          p_refund: number
          p_user: string
        }
        Returns: Json
      }
      cast_poll_vote: {
        Args: { p_option: number; p_poll: string; p_user: string }
        Returns: string
      }
      close_plan_poll: {
        Args: { p_host: string; p_option: number; p_poll: string }
        Returns: string
      }
      community_confirmed: { Args: { p_ids: string[] }; Returns: string[] }
      create_plan_poll: {
        Args: {
          p_kind: string
          p_options: Json
          p_plan: string
          p_question: string
          p_user: string
        }
        Returns: string
      }
      list_pass: {
        Args: { p_pass: string; p_show_start: string; p_user: string }
        Returns: Json
      }
      place_order: { Args: { p_order: Json; p_user: string }; Returns: Json }
      plan_insider: {
        Args: { p_plan: string; p_user: string }
        Returns: boolean
      }
      redeem_order: { Args: { p_order: string; p_user: string }; Returns: Json }
      settle_pass: {
        Args: {
          p_delay_seconds: number
          p_method: string
          p_pass: string
          p_user: string
        }
        Returns: Json
      }
      withdraw_pass: { Args: { p_pass: string; p_user: string }; Returns: Json }
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const
