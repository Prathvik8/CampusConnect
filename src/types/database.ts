export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type UserRole = 'participant' | 'club' | 'admin';
export type OrganizationRole = 'owner' | 'admin' | 'organizer';
export type OrganizationStatus = 'active' | 'suspended' | 'deleted';
export type MemberStatus = 'active' | 'suspended';
export type EventStatus = 'draft' | 'published' | 'cancelled' | 'completed';
export type RegistrationStatus = 'registered' | 'cancelled' | 'waitlisted';

export interface CustomQuestion {
  id: string;
  label: string;
  type: 'text' | 'select' | 'textarea' | 'checkbox';
  options?: string[];
  required: boolean;
}

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          full_name: string;
          email: string | null;
          role: UserRole;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          full_name: string;
          email?: string | null;
          role?: UserRole;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          full_name?: string;
          email?: string | null;
          role?: UserRole;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      organizations: {
        Row: {
          id: string;
          name: string;
          slug: string;
          description: string | null;
          short_description: string | null;
          about_us: string | null;
          profile_photo_url: string | null;
          organization_type: string | null;
          institution_name: string | null;
          official_email: string | null;
          status: OrganizationStatus;
          created_by: string | null;
          created_at: string;
          deleted_at: string | null;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          description?: string | null;
          short_description?: string | null;
          about_us?: string | null;
          profile_photo_url?: string | null;
          organization_type?: string | null;
          institution_name?: string | null;
          official_email?: string | null;
          status?: OrganizationStatus;
          created_by?: string | null;
          created_at?: string;
          deleted_at?: string | null;
        };
        Update: {
          id?: string;
          name?: string;
          slug?: string;
          description?: string | null;
          short_description?: string | null;
          about_us?: string | null;
          profile_photo_url?: string | null;
          organization_type?: string | null;
          institution_name?: string | null;
          official_email?: string | null;
          status?: OrganizationStatus;
          created_by?: string | null;
          created_at?: string;
          deleted_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "organizations_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          }
        ];
      };
      organization_members: {
        Row: {
          organization_id: string;
          user_id: string;
          role: OrganizationRole;
          status: MemberStatus;
          created_at: string;
        };
        Insert: {
          organization_id: string;
          user_id: string;
          role: OrganizationRole;
          status?: MemberStatus;
          created_at?: string;
        };
        Update: {
          organization_id?: string;
          user_id?: string;
          role?: OrganizationRole;
          status?: MemberStatus;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "organization_members_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "organization_members_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          }
        ];
      };
      events: {
        Row: {
          id: string;
          organization_id: string;
          created_by: string;
          title: string;
          slug: string;
          description: string;
          category: string;
          venue: string;
          starts_at: string;
          ends_at: string;
          registration_deadline: string | null;
          capacity: number;
          status: EventStatus;
          poster_path: string | null;
          custom_questions?: Json | null;
          waitlist_enabled?: boolean;
          is_paid?: boolean;
          price?: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          created_by: string;
          title: string;
          slug: string;
          description: string;
          category: string;
          venue: string;
          starts_at: string;
          ends_at: string;
          registration_deadline?: string | null;
          capacity: number;
          status?: EventStatus;
          poster_path?: string | null;
          custom_questions?: Json | null;
          waitlist_enabled?: boolean;
          is_paid?: boolean;
          price?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          created_by?: string;
          title?: string;
          slug?: string;
          description?: string;
          category?: string;
          venue?: string;
          starts_at?: string;
          ends_at?: string;
          registration_deadline?: string | null;
          capacity?: number;
          status?: EventStatus;
          poster_path?: string | null;
          custom_questions?: Json | null;
          waitlist_enabled?: boolean;
          is_paid?: boolean;
          price?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "events_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "events_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          }
        ];
      };
      registrations: {
        Row: {
          id: string;
          event_id: string;
          user_id: string;
          ticket_token_hash: string;
          status: RegistrationStatus;
          registered_at: string;
          cancelled_at: string | null;
          waitlisted_at?: string | null;
          reminder_sent_at?: string | null;
          custom_responses?: Json | null;
          payment_status?: 'free' | 'pending' | 'paid' | 'failed' | 'refunded';
          amount_paid?: number;
          currency?: string;
          order_id?: string | null;
          payment_id?: string | null;
          payment_signature?: string | null;
          paid_at?: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          event_id: string;
          user_id: string;
          ticket_token_hash: string;
          status?: RegistrationStatus;
          registered_at?: string;
          cancelled_at?: string | null;
          waitlisted_at?: string | null;
          reminder_sent_at?: string | null;
          custom_responses?: Json | null;
          payment_status?: 'free' | 'pending' | 'paid' | 'failed' | 'refunded';
          amount_paid?: number;
          currency?: string;
          order_id?: string | null;
          payment_id?: string | null;
          payment_signature?: string | null;
          paid_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          event_id?: string;
          user_id?: string;
          ticket_token_hash?: string;
          status?: RegistrationStatus;
          registered_at?: string;
          cancelled_at?: string | null;
          waitlisted_at?: string | null;
          reminder_sent_at?: string | null;
          custom_responses?: Json | null;
          payment_status?: 'free' | 'pending' | 'paid' | 'failed' | 'refunded';
          amount_paid?: number;
          currency?: string;
          order_id?: string | null;
          payment_id?: string | null;
          payment_signature?: string | null;
          paid_at?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "registrations_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "events";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "registrations_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          }
        ];
      };
      event_checkins: {
        Row: {
          id: string;
          registration_id: string;
          checked_in_by: string;
          checked_in_at: string;
          gate_name: string | null;
        };
        Insert: {
          id?: string;
          registration_id: string;
          checked_in_by: string;
          checked_in_at?: string;
          gate_name?: string | null;
        };
        Update: {
          id?: string;
          registration_id?: string;
          checked_in_by?: string;
          checked_in_at?: string;
          gate_name?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "event_checkins_registration_id_fkey";
            columns: ["registration_id"];
            isOneToOne: true;
            referencedRelation: "registrations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "event_checkins_checked_in_by_fkey";
            columns: ["checked_in_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          }
        ];
      };
      admin_audit_logs: {
        Row: {
          id: string;
          admin_id: string;
          action: string;
          target_type: string;
          target_id: string;
          metadata: Json | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          admin_id: string;
          action: string;
          target_type: string;
          target_id: string;
          metadata?: Json | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          admin_id?: string;
          action?: string;
          target_type?: string;
          target_id?: string;
          metadata?: Json | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "admin_audit_logs_admin_id_fkey";
            columns: ["admin_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          }
        ];
      };
      certificates: {
        Row: {
          id: string;
          registration_id: string;
          event_id: string;
          user_id: string;
          certificate_code: string;
          issued_at: string;
          metadata: Json | null;
        };
        Insert: {
          id?: string;
          registration_id: string;
          event_id: string;
          user_id: string;
          certificate_code: string;
          issued_at?: string;
          metadata?: Json | null;
        };
        Update: {
          id?: string;
          registration_id?: string;
          event_id?: string;
          user_id?: string;
          certificate_code?: string;
          issued_at?: string;
          metadata?: Json | null;
        };
        Relationships: [
          {
            foreignKeyName: "certificates_registration_id_fkey";
            columns: ["registration_id"];
            isOneToOne: true;
            referencedRelation: "registrations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "certificates_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "events";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "certificates_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          }
        ];
      };
      payments: {
        Row: {
          id: string;
          registration_id: string | null;
          event_id: string;
          user_id: string;
          order_id: string;
          payment_id: string | null;
          signature: string | null;
          amount: number;
          currency: string;
          status: 'created' | 'authorized' | 'captured' | 'failed' | 'refunded';
          receipt: string | null;
          error_code: string | null;
          error_description: string | null;
          metadata: Json | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          registration_id?: string | null;
          event_id: string;
          user_id: string;
          order_id: string;
          payment_id?: string | null;
          signature?: string | null;
          amount: number;
          currency?: string;
          status?: 'created' | 'authorized' | 'captured' | 'failed' | 'refunded';
          receipt?: string | null;
          error_code?: string | null;
          error_description?: string | null;
          metadata?: Json | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          registration_id?: string | null;
          event_id?: string;
          user_id?: string;
          order_id?: string;
          payment_id?: string | null;
          signature?: string | null;
          amount?: number;
          currency?: string;
          status?: 'created' | 'authorized' | 'captured' | 'failed' | 'refunded';
          receipt?: string | null;
          error_code?: string | null;
          error_description?: string | null;
          metadata?: Json | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payments_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "events";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payments_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          }
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      is_admin: {
        Args: {
          p_user_id: string;
        };
        Returns: boolean;
      };
      register_for_event: {
        Args: {
          p_event_id: string;
          p_user_id: string;
          p_ticket_token_hash: string;
          p_custom_responses?: Json;
        };
        Returns: {
          registration_id: string;
          status?: string;
          result_status?: string;
          message: string;
        }[];
      };
      validate_and_checkin_ticket: {
        Args: {
          p_event_id: string;
          p_ticket_token_hash: string;
          p_checked_in_by: string;
          p_gate_name?: string;
        };
        Returns: {
          success: boolean;
          code: string;
          message: string;
          registration_id?: string;
          participant_name?: string;
          checked_in_at?: string;
        }[];
      };
    };
  };
};

export type Profile = Database['public']['Tables']['profiles']['Row'];
export type Organization = Database['public']['Tables']['organizations']['Row'];
export type OrganizationMember = Database['public']['Tables']['organization_members']['Row'];
export type Event = Database['public']['Tables']['events']['Row'];
export type Registration = Database['public']['Tables']['registrations']['Row'];
export type EventCheckin = Database['public']['Tables']['event_checkins']['Row'];
export type AdminAuditLog = Database['public']['Tables']['admin_audit_logs']['Row'];
export type Certificate = Database['public']['Tables']['certificates']['Row'];
export type Payment = Database['public']['Tables']['payments']['Row'];
