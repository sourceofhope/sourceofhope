
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "agreement_templates": {
                  Row: {
                    "active": boolean,"always_required": boolean,"created_at": string,"docusign_template_id": string | null,"id": string,"key": string,"minor_template_id": string | null,"name": string,"updated_at": string,"valid_months": number
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"always_required"?: boolean,"created_at"?: string,"docusign_template_id"?: string | null,"id"?: string,"key": string,"minor_template_id"?: string | null,"name": string,"updated_at"?: string,"valid_months"?: number
                  }
                  Update: {
                    "active"?: boolean,"always_required"?: boolean,"created_at"?: string,"docusign_template_id"?: string | null,"id"?: string,"key"?: string,"minor_template_id"?: string | null,"name"?: string,"updated_at"?: string,"valid_months"?: number
                  }
                  Relationships: [
                    
                  ]
                },"agreements": {
                  Row: {
                    "completed_at": string | null,"created_at": string,"envelope_id": string | null,"id": string,"locale": string,"sent_at": string | null,"signer_person_id": string,"status": string,"subject_person_id": string,"template_id": string,"template_version": string,"type": string,"updated_at": string,"valid_until": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "completed_at"?: string | null,"created_at"?: string,"envelope_id"?: string | null,"id"?: string,"locale"?: string,"sent_at"?: string | null,"signer_person_id": string,"status"?: string,"subject_person_id": string,"template_id": string,"template_version": string,"type": string,"updated_at"?: string,"valid_until"?: string | null
                  }
                  Update: {
                    "completed_at"?: string | null,"created_at"?: string,"envelope_id"?: string | null,"id"?: string,"locale"?: string,"sent_at"?: string | null,"signer_person_id"?: string,"status"?: string,"subject_person_id"?: string,"template_id"?: string,"template_version"?: string,"type"?: string,"updated_at"?: string,"valid_until"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "agreements_signer_person_id_fkey"
      columns: ["signer_person_id"]
isOneToOne: false
      referencedRelation: "people"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "agreements_subject_person_id_fkey"
      columns: ["subject_person_id"]
isOneToOne: false
      referencedRelation: "people"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "agreements_type_fkey"
      columns: ["type"]
isOneToOne: false
      referencedRelation: "agreement_templates"
      referencedColumns: ["key"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "action": string,"actor_kind": string,"actor_staff_id": string | null,"after": Json | null,"at": string,"before": Json | null,"created_at": string,"id": string,"target_id": string | null,"target_type": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_kind"?: string,"actor_staff_id"?: string | null,"after"?: Json | null,"at"?: string,"before"?: Json | null,"created_at"?: string,"id"?: string,"target_id"?: string | null,"target_type": string,"updated_at"?: string
                  }
                  Update: {
                    "action"?: string,"actor_kind"?: string,"actor_staff_id"?: string | null,"after"?: Json | null,"at"?: string,"before"?: Json | null,"created_at"?: string,"id"?: string,"target_id"?: string | null,"target_type"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_log_actor_staff_id_fkey"
      columns: ["actor_staff_id"]
isOneToOne: false
      referencedRelation: "staff_users"
      referencedColumns: ["id"]
    }
                  ]
                },"campaign_links": {
                  Row: {
                    "created_at": string,"created_by": string | null,"event_id": string | null,"id": string,"placement": string,"updated_at": string,"url": string,"utm_campaign": string,"utm_content": string | null,"utm_medium": string,"utm_source": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"event_id"?: string | null,"id"?: string,"placement": string,"updated_at"?: string,"url": string,"utm_campaign": string,"utm_content"?: string | null,"utm_medium": string,"utm_source": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"event_id"?: string | null,"id"?: string,"placement"?: string,"updated_at"?: string,"url"?: string,"utm_campaign"?: string,"utm_content"?: string | null,"utm_medium"?: string,"utm_source"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "campaign_links_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "staff_users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "campaign_links_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    }
                  ]
                },"check_ins": {
                  Row: {
                    "checked_in_at": string,"checked_in_by": string | null,"created_at": string,"id": string,"registration_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "checked_in_at"?: string,"checked_in_by"?: string | null,"created_at"?: string,"id"?: string,"registration_id": string,"updated_at"?: string
                  }
                  Update: {
                    "checked_in_at"?: string,"checked_in_by"?: string | null,"created_at"?: string,"id"?: string,"registration_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "check_ins_checked_in_by_fkey"
      columns: ["checked_in_by"]
isOneToOne: false
      referencedRelation: "staff_users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "check_ins_registration_id_fkey"
      columns: ["registration_id"]
isOneToOne: true
      referencedRelation: "volunteer_registrations"
      referencedColumns: ["id"]
    }
                  ]
                },"event_photos": {
                  Row: {
                    "alt": string,"asset_id": string,"consent_cleared": boolean,"created_at": string,"created_by": string | null,"event_id": string,"id": string,"position": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "alt"?: string,"asset_id": string,"consent_cleared"?: boolean,"created_at"?: string,"created_by"?: string | null,"event_id": string,"id"?: string,"position"?: number,"updated_at"?: string
                  }
                  Update: {
                    "alt"?: string,"asset_id"?: string,"consent_cleared"?: boolean,"created_at"?: string,"created_by"?: string | null,"event_id"?: string,"id"?: string,"position"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_photos_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "staff_users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_photos_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    }
                  ]
                },"event_publications": {
                  Row: {
                    "created_at": string,"event_id": string,"external_id": string | null,"external_url": string | null,"id": string,"last_error": string | null,"last_published_at": string | null,"platform": string,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"external_id"?: string | null,"external_url"?: string | null,"id"?: string,"last_error"?: string | null,"last_published_at"?: string | null,"platform": string,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"external_id"?: string | null,"external_url"?: string | null,"id"?: string,"last_error"?: string | null,"last_published_at"?: string | null,"platform"?: string,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_publications_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    }
                  ]
                },"event_questions": {
                  Row: {
                    "created_at": string,"event_id": string,"help": string | null,"id": string,"kind": string,"label": string,"options": (string)[],"position": number,"required": boolean,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"help"?: string | null,"id"?: string,"kind": string,"label": string,"options"?: (string)[],"position"?: number,"required"?: boolean,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"help"?: string | null,"id"?: string,"kind"?: string,"label"?: string,"options"?: (string)[],"position"?: number,"required"?: boolean,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_questions_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    }
                  ]
                },"event_shifts": {
                  Row: {
                    "capacity": number,"created_at": string,"ends_at": string,"event_id": string,"id": string,"label": string,"starts_at": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "capacity": number,"created_at"?: string,"ends_at": string,"event_id": string,"id"?: string,"label": string,"starts_at": string,"updated_at"?: string
                  }
                  Update: {
                    "capacity"?: number,"created_at"?: string,"ends_at"?: string,"event_id"?: string,"id"?: string,"label"?: string,"starts_at"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_shifts_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    }
                  ]
                },"event_texts": {
                  Row: {
                    "accessibility": string | null,"created_at": string,"description": string | null,"event_id": string,"guest_bring": string | null,"guest_cost": string | null,"guest_who": string | null,"id": string,"locale": string,"machine_translated": boolean,"source_hash": string | null,"summary": string | null,"title": string,"updated_at": string,"volunteer_expect": string | null,"volunteer_wear": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "accessibility"?: string | null,"created_at"?: string,"description"?: string | null,"event_id": string,"guest_bring"?: string | null,"guest_cost"?: string | null,"guest_who"?: string | null,"id"?: string,"locale": string,"machine_translated"?: boolean,"source_hash"?: string | null,"summary"?: string | null,"title": string,"updated_at"?: string,"volunteer_expect"?: string | null,"volunteer_wear"?: string | null
                  }
                  Update: {
                    "accessibility"?: string | null,"created_at"?: string,"description"?: string | null,"event_id"?: string,"guest_bring"?: string | null,"guest_cost"?: string | null,"guest_who"?: string | null,"id"?: string,"locale"?: string,"machine_translated"?: boolean,"source_hash"?: string | null,"summary"?: string | null,"title"?: string,"updated_at"?: string,"volunteer_expect"?: string | null,"volunteer_wear"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_texts_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    }
                  ]
                },"eventbrite_orders": {
                  Row: {
                    "cancelled_at": string | null,"created_at": string,"event_id": string,"handled_at": string | null,"handled_by": string | null,"note": string | null,"order_id": string,"outcome": string,"party_id": string | null,"ticket_count": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cancelled_at"?: string | null,"created_at"?: string,"event_id": string,"handled_at"?: string | null,"handled_by"?: string | null,"note"?: string | null,"order_id": string,"outcome": string,"party_id"?: string | null,"ticket_count": number,"updated_at"?: string
                  }
                  Update: {
                    "cancelled_at"?: string | null,"created_at"?: string,"event_id"?: string,"handled_at"?: string | null,"handled_by"?: string | null,"note"?: string | null,"order_id"?: string,"outcome"?: string,"party_id"?: string | null,"ticket_count"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "eventbrite_orders_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "eventbrite_orders_handled_by_fkey"
      columns: ["handled_by"]
isOneToOne: false
      referencedRelation: "staff_users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "eventbrite_orders_party_id_fkey"
      columns: ["party_id"]
isOneToOne: false
      referencedRelation: "volunteer_parties"
      referencedColumns: ["id"]
    }
                  ]
                },"events": {
                  Row: {
                    "accompany_under_age": number,"address": string | null,"closed_out_at": string | null,"closed_out_by": string | null,"created_at": string,"created_by": string | null,"cutoff_offset": string,"ends_at": string,"hero_image_asset": Json | null,"id": string,"languages": (string)[],"min_age": number | null,"need_categories": (string)[],"open_to_public": boolean,"ownership": string,"partner_name": string | null,"partner_signup_url": string | null,"program_key": string | null,"published_at": string | null,"required_agreements": (string)[],"slug": string,"starts_at": string,"status": string,"timezone": string,"updated_at": string,"venue_name": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "accompany_under_age"?: number,"address"?: string | null,"closed_out_at"?: string | null,"closed_out_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"cutoff_offset"?: string,"ends_at": string,"hero_image_asset"?: Json | null,"id"?: string,"languages"?: (string)[],"min_age"?: number | null,"need_categories"?: (string)[],"open_to_public"?: boolean,"ownership"?: string,"partner_name"?: string | null,"partner_signup_url"?: string | null,"program_key"?: string | null,"published_at"?: string | null,"required_agreements"?: (string)[],"slug": string,"starts_at": string,"status"?: string,"timezone"?: string,"updated_at"?: string,"venue_name"?: string | null
                  }
                  Update: {
                    "accompany_under_age"?: number,"address"?: string | null,"closed_out_at"?: string | null,"closed_out_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"cutoff_offset"?: string,"ends_at"?: string,"hero_image_asset"?: Json | null,"id"?: string,"languages"?: (string)[],"min_age"?: number | null,"need_categories"?: (string)[],"open_to_public"?: boolean,"ownership"?: string,"partner_name"?: string | null,"partner_signup_url"?: string | null,"program_key"?: string | null,"published_at"?: string | null,"required_agreements"?: (string)[],"slug"?: string,"starts_at"?: string,"status"?: string,"timezone"?: string,"updated_at"?: string,"venue_name"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "events_closed_out_by_fkey"
      columns: ["closed_out_by"]
isOneToOne: false
      referencedRelation: "staff_users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "staff_users"
      referencedColumns: ["id"]
    }
                  ]
                },"inquiries": {
                  Row: {
                    "business_name": string | null,"closed_at": string | null,"created_at": string,"id": string,"landing_path": string | null,"logo_listing_consent": boolean | null,"message": string | null,"owner_staff_id": string | null,"person_id": string | null,"preferred_contact": string | null,"status": string,"tier_key": string | null,"type": string,"updated_at": string,"utm_campaign": string | null,"utm_content": string | null,"utm_medium": string | null,"utm_source": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "business_name"?: string | null,"closed_at"?: string | null,"created_at"?: string,"id"?: string,"landing_path"?: string | null,"logo_listing_consent"?: boolean | null,"message"?: string | null,"owner_staff_id"?: string | null,"person_id"?: string | null,"preferred_contact"?: string | null,"status"?: string,"tier_key"?: string | null,"type": string,"updated_at"?: string,"utm_campaign"?: string | null,"utm_content"?: string | null,"utm_medium"?: string | null,"utm_source"?: string | null
                  }
                  Update: {
                    "business_name"?: string | null,"closed_at"?: string | null,"created_at"?: string,"id"?: string,"landing_path"?: string | null,"logo_listing_consent"?: boolean | null,"message"?: string | null,"owner_staff_id"?: string | null,"person_id"?: string | null,"preferred_contact"?: string | null,"status"?: string,"tier_key"?: string | null,"type"?: string,"updated_at"?: string,"utm_campaign"?: string | null,"utm_content"?: string | null,"utm_medium"?: string | null,"utm_source"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "inquiries_owner_staff_id_fkey"
      columns: ["owner_staff_id"]
isOneToOne: false
      referencedRelation: "staff_users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inquiries_person_id_fkey"
      columns: ["person_id"]
isOneToOne: false
      referencedRelation: "people"
      referencedColumns: ["id"]
    }
                  ]
                },"inquiry_notes": {
                  Row: {
                    "body": string,"created_at": string,"id": string,"inquiry_id": string,"staff_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"id"?: string,"inquiry_id": string,"staff_id"?: string | null
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"id"?: string,"inquiry_id"?: string,"staff_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "inquiry_notes_inquiry_id_fkey"
      columns: ["inquiry_id"]
isOneToOne: false
      referencedRelation: "inquiries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inquiry_notes_staff_id_fkey"
      columns: ["staff_id"]
isOneToOne: false
      referencedRelation: "staff_users"
      referencedColumns: ["id"]
    }
                  ]
                },"intake_review": {
                  Row: {
                    "candidate_person_ids": (string)[],"created_at": string,"event_id": string | null,"external_ref": string | null,"id": string,"person_id": string | null,"reason": string,"resolved_at": string | null,"resolved_by": string | null,"source": string,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "candidate_person_ids"?: (string)[],"created_at"?: string,"event_id"?: string | null,"external_ref"?: string | null,"id"?: string,"person_id"?: string | null,"reason"?: string,"resolved_at"?: string | null,"resolved_by"?: string | null,"source": string,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "candidate_person_ids"?: (string)[],"created_at"?: string,"event_id"?: string | null,"external_ref"?: string | null,"id"?: string,"person_id"?: string | null,"reason"?: string,"resolved_at"?: string | null,"resolved_by"?: string | null,"source"?: string,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "intake_review_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "intake_review_person_id_fkey"
      columns: ["person_id"]
isOneToOne: false
      referencedRelation: "people"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "intake_review_resolved_by_fkey"
      columns: ["resolved_by"]
isOneToOne: false
      referencedRelation: "staff_users"
      referencedColumns: ["id"]
    }
                  ]
                },"integration_events": {
                  Row: {
                    "attempts": number,"created_at": string,"error": string | null,"external_event_id": string,"id": string,"processed_at": string | null,"provider": string,"received_at": string,"status": string,"type": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"created_at"?: string,"error"?: string | null,"external_event_id": string,"id"?: string,"processed_at"?: string | null,"provider": string,"received_at"?: string,"status"?: string,"type": string,"updated_at"?: string
                  }
                  Update: {
                    "attempts"?: number,"created_at"?: string,"error"?: string | null,"external_event_id"?: string,"id"?: string,"processed_at"?: string | null,"provider"?: string,"received_at"?: string,"status"?: string,"type"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"job_runs": {
                  Row: {
                    "created_at": string,"finished_at": string | null,"id": string,"job": string,"started_at": string,"status": string,"summary": Json | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"finished_at"?: string | null,"id"?: string,"job": string,"started_at"?: string,"status"?: string,"summary"?: Json | null,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"finished_at"?: string | null,"id"?: string,"job"?: string,"started_at"?: string,"status"?: string,"summary"?: Json | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"link_tokens": {
                  Row: {
                    "created_at": string,"expires_at": string,"id": string,"purpose": string,"revoked_at": string | null,"subject_id": string,"subject_type": string,"token_hash": string,"updated_at": string,"used_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expires_at": string,"id"?: string,"purpose": string,"revoked_at"?: string | null,"subject_id": string,"subject_type": string,"token_hash": string,"updated_at"?: string,"used_at"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"expires_at"?: string,"id"?: string,"purpose"?: string,"revoked_at"?: string | null,"subject_id"?: string,"subject_type"?: string,"token_hash"?: string,"updated_at"?: string,"used_at"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"party_answers": {
                  Row: {
                    "created_at": string,"id": string,"party_id": string,"question_id": string,"updated_at": string,"value": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"party_id": string,"question_id": string,"updated_at"?: string,"value": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"party_id"?: string,"question_id"?: string,"updated_at"?: string,"value"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "party_answers_party_id_fkey"
      columns: ["party_id"]
isOneToOne: false
      referencedRelation: "volunteer_parties"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "party_answers_question_id_fkey"
      columns: ["question_id"]
isOneToOne: false
      referencedRelation: "event_questions"
      referencedColumns: ["id"]
    }
                  ]
                },"payments": {
                  Row: {
                    "amount_cents": number,"created_at": string,"designation": string | null,"failed_at": string | null,"fee_covered_cents": number,"id": string,"kind": string,"landing_path": string | null,"person_id": string | null,"provider": string,"provider_ref": string,"public_ref": string,"receipt_sent_at": string | null,"refunded_cents": number,"status": string,"subscription_id": string | null,"tribute_name": string | null,"tribute_type": string | null,"updated_at": string,"utm_campaign": string | null,"utm_content": string | null,"utm_medium": string | null,"utm_source": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"created_at"?: string,"designation"?: string | null,"failed_at"?: string | null,"fee_covered_cents"?: number,"id"?: string,"kind": string,"landing_path"?: string | null,"person_id"?: string | null,"provider": string,"provider_ref": string,"public_ref"?: string,"receipt_sent_at"?: string | null,"refunded_cents"?: number,"status"?: string,"subscription_id"?: string | null,"tribute_name"?: string | null,"tribute_type"?: string | null,"updated_at"?: string,"utm_campaign"?: string | null,"utm_content"?: string | null,"utm_medium"?: string | null,"utm_source"?: string | null
                  }
                  Update: {
                    "amount_cents"?: number,"created_at"?: string,"designation"?: string | null,"failed_at"?: string | null,"fee_covered_cents"?: number,"id"?: string,"kind"?: string,"landing_path"?: string | null,"person_id"?: string | null,"provider"?: string,"provider_ref"?: string,"public_ref"?: string,"receipt_sent_at"?: string | null,"refunded_cents"?: number,"status"?: string,"subscription_id"?: string | null,"tribute_name"?: string | null,"tribute_type"?: string | null,"updated_at"?: string,"utm_campaign"?: string | null,"utm_content"?: string | null,"utm_medium"?: string | null,"utm_source"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "payments_person_id_fkey"
      columns: ["person_id"]
isOneToOne: false
      referencedRelation: "people"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_subscription_fk"
      columns: ["subscription_id"]
isOneToOne: false
      referencedRelation: "subscriptions"
      referencedColumns: ["id"]
    }
                  ]
                },"people": {
                  Row: {
                    "anonymized_at": string | null,"birth_year": number | null,"created_at": string,"email": string | null,"first_name": string,"id": string,"last_activity_at": string | null,"last_name": string,"phone": string | null,"preferred_locale": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "anonymized_at"?: string | null,"birth_year"?: number | null,"created_at"?: string,"email"?: string | null,"first_name": string,"id"?: string,"last_activity_at"?: string | null,"last_name": string,"phone"?: string | null,"preferred_locale"?: string,"updated_at"?: string
                  }
                  Update: {
                    "anonymized_at"?: string | null,"birth_year"?: number | null,"created_at"?: string,"email"?: string | null,"first_name"?: string,"id"?: string,"last_activity_at"?: string | null,"last_name"?: string,"phone"?: string | null,"preferred_locale"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"rate_limits": {
                  Row: {
                    "created_at": string,"expires_at": string,"hits": number,"id": string,"key": string,"updated_at": string,"window_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expires_at": string,"hits"?: number,"id"?: string,"key": string,"updated_at"?: string,"window_start": string
                  }
                  Update: {
                    "created_at"?: string,"expires_at"?: string,"hits"?: number,"id"?: string,"key"?: string,"updated_at"?: string,"window_start"?: string
                  }
                  Relationships: [
                    
                  ]
                },"registration_shifts": {
                  Row: {
                    "created_at": string,"event_id": string,"id": string,"registration_id": string,"shift_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"id"?: string,"registration_id": string,"shift_id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"id"?: string,"registration_id"?: string,"shift_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "registration_shifts_registration_id_event_id_fkey"
      columns: ["registration_id","event_id"]
isOneToOne: false
      referencedRelation: "volunteer_registrations"
      referencedColumns: ["id","event_id"]
    },{
      foreignKeyName: "registration_shifts_shift_id_event_id_fkey"
      columns: ["shift_id","event_id"]
isOneToOne: false
      referencedRelation: "event_shifts"
      referencedColumns: ["id","event_id"]
    }
                  ]
                },"registration_status_history": {
                  Row: {
                    "actor_kind": string,"actor_staff_id": string | null,"created_at": string,"from_status": string | null,"id": string,"reason": string | null,"registration_id": string,"to_status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_kind": string,"actor_staff_id"?: string | null,"created_at"?: string,"from_status"?: string | null,"id"?: string,"reason"?: string | null,"registration_id": string,"to_status": string,"updated_at"?: string
                  }
                  Update: {
                    "actor_kind"?: string,"actor_staff_id"?: string | null,"created_at"?: string,"from_status"?: string | null,"id"?: string,"reason"?: string | null,"registration_id"?: string,"to_status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "registration_status_history_actor_staff_id_fkey"
      columns: ["actor_staff_id"]
isOneToOne: false
      referencedRelation: "staff_users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "registration_status_history_registration_id_fkey"
      columns: ["registration_id"]
isOneToOne: false
      referencedRelation: "volunteer_registrations"
      referencedColumns: ["id"]
    }
                  ]
                },"reminders_sent": {
                  Row: {
                    "created_at": string,"id": string,"kind": string,"registration_id": string,"sent_at": string,"sent_on": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"kind": string,"registration_id": string,"sent_at"?: string,"sent_on"?: string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"kind"?: string,"registration_id"?: string,"sent_at"?: string,"sent_on"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reminders_sent_registration_id_fkey"
      columns: ["registration_id"]
isOneToOne: false
      referencedRelation: "volunteer_registrations"
      referencedColumns: ["id"]
    }
                  ]
                },"roster_exports": {
                  Row: {
                    "byte_size": number,"created_at": string,"created_by": string | null,"event_id": string,"expires_at": string,"fields": (string)[],"file_name": string,"id": string,"kind": string,"storage_path": string
                  }
                  ComputedFields: never
                  Insert: {
                    "byte_size": number,"created_at"?: string,"created_by"?: string | null,"event_id": string,"expires_at"?: string,"fields"?: (string)[],"file_name": string,"id"?: string,"kind": string,"storage_path": string
                  }
                  Update: {
                    "byte_size"?: number,"created_at"?: string,"created_by"?: string | null,"event_id"?: string,"expires_at"?: string,"fields"?: (string)[],"file_name"?: string,"id"?: string,"kind"?: string,"storage_path"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "roster_exports_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "staff_users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "roster_exports_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    }
                  ]
                },"staff_permissions": {
                  Row: {
                    "created_at": string,"granted_at": string,"granted_by": string | null,"id": string,"permission_key": string,"staff_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"granted_at"?: string,"granted_by"?: string | null,"id"?: string,"permission_key": string,"staff_id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"granted_at"?: string,"granted_by"?: string | null,"id"?: string,"permission_key"?: string,"staff_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "staff_permissions_granted_by_fkey"
      columns: ["granted_by"]
isOneToOne: false
      referencedRelation: "staff_users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "staff_permissions_staff_id_fkey"
      columns: ["staff_id"]
isOneToOne: false
      referencedRelation: "staff_users"
      referencedColumns: ["id"]
    }
                  ]
                },"staff_users": {
                  Row: {
                    "active": boolean,"auth_user_id": string | null,"created_at": string,"email": string,"id": string,"is_admin": boolean,"last_sign_in_at": string | null,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"auth_user_id"?: string | null,"created_at"?: string,"email": string,"id"?: string,"is_admin"?: boolean,"last_sign_in_at"?: string | null,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"auth_user_id"?: string | null,"created_at"?: string,"email"?: string,"id"?: string,"is_admin"?: boolean,"last_sign_in_at"?: string | null,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"store_order_items": {
                  Row: {
                    "created_at": string,"id": string,"order_id": string,"product_id": string,"quantity": number,"size": string | null,"title": string,"unit_price_cents": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"order_id": string,"product_id": string,"quantity": number,"size"?: string | null,"title": string,"unit_price_cents": number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"order_id"?: string,"product_id"?: string,"quantity"?: number,"size"?: string | null,"title"?: string,"unit_price_cents"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "store_order_items_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "store_orders"
      referencedColumns: ["id"]
    }
                  ]
                },"store_orders": {
                  Row: {
                    "contact_email": string | null,"contact_name": string | null,"contact_phone": string | null,"created_at": string,"fee_cents": number,"fulfilled_at": string | null,"fulfilled_by": string | null,"id": string,"paid_at": string | null,"payment_ref": string | null,"provider": string,"provider_ref": string,"shipping_cents": number,"shipping_city": string | null,"shipping_country": string | null,"shipping_line1": string | null,"shipping_line2": string | null,"shipping_method": string | null,"shipping_postal_code": string | null,"shipping_state": string | null,"staff_note": string | null,"status": string,"subtotal_cents": number,"tax_cents": number,"total_cents": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "contact_email"?: string | null,"contact_name"?: string | null,"contact_phone"?: string | null,"created_at"?: string,"fee_cents"?: number,"fulfilled_at"?: string | null,"fulfilled_by"?: string | null,"id"?: string,"paid_at"?: string | null,"payment_ref"?: string | null,"provider": string,"provider_ref": string,"shipping_cents"?: number,"shipping_city"?: string | null,"shipping_country"?: string | null,"shipping_line1"?: string | null,"shipping_line2"?: string | null,"shipping_method"?: string | null,"shipping_postal_code"?: string | null,"shipping_state"?: string | null,"staff_note"?: string | null,"status"?: string,"subtotal_cents": number,"tax_cents"?: number,"total_cents": number,"updated_at"?: string
                  }
                  Update: {
                    "contact_email"?: string | null,"contact_name"?: string | null,"contact_phone"?: string | null,"created_at"?: string,"fee_cents"?: number,"fulfilled_at"?: string | null,"fulfilled_by"?: string | null,"id"?: string,"paid_at"?: string | null,"payment_ref"?: string | null,"provider"?: string,"provider_ref"?: string,"shipping_cents"?: number,"shipping_city"?: string | null,"shipping_country"?: string | null,"shipping_line1"?: string | null,"shipping_line2"?: string | null,"shipping_method"?: string | null,"shipping_postal_code"?: string | null,"shipping_state"?: string | null,"staff_note"?: string | null,"status"?: string,"subtotal_cents"?: number,"tax_cents"?: number,"total_cents"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "store_orders_fulfilled_by_fkey"
      columns: ["fulfilled_by"]
isOneToOne: false
      referencedRelation: "staff_users"
      referencedColumns: ["id"]
    }
                  ]
                },"subscriptions": {
                  Row: {
                    "amount_cents": number,"business_name": string | null,"canceled_at": string | null,"created_at": string,"designation": string | null,"id": string,"kind": string,"landing_path": string | null,"logo_listing_consent": boolean,"person_id": string | null,"provider": string,"provider_customer_ref": string | null,"provider_ref": string,"status": string,"tier_key": string | null,"tribute_name": string | null,"tribute_type": string | null,"updated_at": string,"utm_campaign": string | null,"utm_content": string | null,"utm_medium": string | null,"utm_source": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"business_name"?: string | null,"canceled_at"?: string | null,"created_at"?: string,"designation"?: string | null,"id"?: string,"kind": string,"landing_path"?: string | null,"logo_listing_consent"?: boolean,"person_id"?: string | null,"provider": string,"provider_customer_ref"?: string | null,"provider_ref": string,"status"?: string,"tier_key"?: string | null,"tribute_name"?: string | null,"tribute_type"?: string | null,"updated_at"?: string,"utm_campaign"?: string | null,"utm_content"?: string | null,"utm_medium"?: string | null,"utm_source"?: string | null
                  }
                  Update: {
                    "amount_cents"?: number,"business_name"?: string | null,"canceled_at"?: string | null,"created_at"?: string,"designation"?: string | null,"id"?: string,"kind"?: string,"landing_path"?: string | null,"logo_listing_consent"?: boolean,"person_id"?: string | null,"provider"?: string,"provider_customer_ref"?: string | null,"provider_ref"?: string,"status"?: string,"tier_key"?: string | null,"tribute_name"?: string | null,"tribute_type"?: string | null,"updated_at"?: string,"utm_campaign"?: string | null,"utm_content"?: string | null,"utm_medium"?: string | null,"utm_source"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "subscriptions_person_id_fkey"
      columns: ["person_id"]
isOneToOne: false
      referencedRelation: "people"
      referencedColumns: ["id"]
    }
                  ]
                },"translation_cache": {
                  Row: {
                    "created_at": string,"glossary_version": string,"id": string,"provider": string,"source_hash": string,"source_locale": string,"target_locale": string,"text": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"glossary_version": string,"id"?: string,"provider": string,"source_hash": string,"source_locale": string,"target_locale": string,"text": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"glossary_version"?: string,"id"?: string,"provider"?: string,"source_hash"?: string,"source_locale"?: string,"target_locale"?: string,"text"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"volunteer_parties": {
                  Row: {
                    "created_at": string,"event_id": string,"eventbrite_order_id": string | null,"id": string,"intake_finished_at": string | null,"intake_party_size": number | null,"landing_path": string | null,"registrant_person_id": string,"source": string,"updated_at": string,"utm_campaign": string | null,"utm_content": string | null,"utm_medium": string | null,"utm_source": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"eventbrite_order_id"?: string | null,"id"?: string,"intake_finished_at"?: string | null,"intake_party_size"?: number | null,"landing_path"?: string | null,"registrant_person_id": string,"source"?: string,"updated_at"?: string,"utm_campaign"?: string | null,"utm_content"?: string | null,"utm_medium"?: string | null,"utm_source"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"eventbrite_order_id"?: string | null,"id"?: string,"intake_finished_at"?: string | null,"intake_party_size"?: number | null,"landing_path"?: string | null,"registrant_person_id"?: string,"source"?: string,"updated_at"?: string,"utm_campaign"?: string | null,"utm_content"?: string | null,"utm_medium"?: string | null,"utm_source"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "volunteer_parties_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "volunteer_parties_registrant_person_id_fkey"
      columns: ["registrant_person_id"]
isOneToOne: false
      referencedRelation: "people"
      referencedColumns: ["id"]
    }
                  ]
                },"volunteer_registrations": {
                  Row: {
                    "created_at": string,"event_id": string,"eventbrite_attendee_id": string | null,"exception_reason": string | null,"guardian_person_id": string | null,"id": string,"is_minor": boolean,"party_id": string,"person_id": string,"photo_consent": boolean | null,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"eventbrite_attendee_id"?: string | null,"exception_reason"?: string | null,"guardian_person_id"?: string | null,"id"?: string,"is_minor"?: boolean,"party_id": string,"person_id": string,"photo_consent"?: boolean | null,"status": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"eventbrite_attendee_id"?: string | null,"exception_reason"?: string | null,"guardian_person_id"?: string | null,"id"?: string,"is_minor"?: boolean,"party_id"?: string,"person_id"?: string,"photo_consent"?: boolean | null,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "volunteer_registrations_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "volunteer_registrations_guardian_person_id_fkey"
      columns: ["guardian_person_id"]
isOneToOne: false
      referencedRelation: "people"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "volunteer_registrations_party_id_event_id_fkey"
      columns: ["party_id","event_id"]
isOneToOne: false
      referencedRelation: "volunteer_parties"
      referencedColumns: ["id","event_id"]
    },{
      foreignKeyName: "volunteer_registrations_person_id_fkey"
      columns: ["person_id"]
isOneToOne: false
      referencedRelation: "people"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "apply_retention":
{ Args: { "p_now"?: string }; Returns: Json
                           },
"change_registration_shifts":
{ Args: { "p_registration": string,"p_shift_ids": (string)[] }; Returns: undefined
                           },
"check_in_registration":
{ Args: { "p_registration": string,"p_staff": string }; Returns: Json
                           },
"close_out_event":
{ Args: { "p_event": string,"p_staff": string }; Returns: Json
                           },
"create_volunteer_party":
{ Args: { "p": Json }; Returns: Json
                           },
"import_eventbrite_order":
{ Args: { "p": Json }; Returns: Json
                           },
"intake_match_person":
{ Args: { "p_email": string,"p_first": string,"p_last": string,"p_locale": string }; Returns: Record<string, unknown>
                           },
"merge_intake_person":
{ Args: { "p_into": string,"p_review": string,"p_staff": string }; Returns: Json
                           },
"rate_limit_hit":
{ Args: { "p_key": string,"p_window_seconds": number,"p_window_start": string }; Returns: number
                           },
"report_events":
{ Args: { "p_from"?: string,"p_to"?: string }; Returns: {
              "cancelled": number,"checked_in": number,"event_id": string,"no_show": number,"removed_at_cutoff": number,"signed_up": number,"starts_at": string,"title": string,"volunteer_minutes": number
            }[]
                           },
"report_giving":
{ Args: { "p_from"?: string,"p_to"?: string }; Returns: {
              "dimension": string,"key": string,"payments": number,"received_cents": number,"refunded_cents": number
            }[]
                           },
"set_registration_status":
{ Args: { "p_actor_kind": string,"p_actor_staff": string,"p_from": string,"p_reason": string,"p_registration": string,"p_to": string }; Returns: boolean
                           },
"shift_spots_taken":
{ Args: { "p_event_ids": (string)[] }; Returns: {
              "shift_id": string,"taken": number
            }[]
                           },
"undo_check_in":
{ Args: { "p_registration": string,"p_staff": string }; Returns: Json
                           },
"webhook_claim":
{ Args: { "p_external_event_id": string,"p_provider": string,"p_type": string }; Returns: {
              "attempts": number,"is_new": boolean,"status": string
            }[]
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            
          }
        }
} as const
