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
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      absences_personnel: {
        Row: {
          commentaire: string | null
          created_at: string
          created_by: string
          id: string
          jour: string
          motif: string
          profile_id: string
        }
        Insert: {
          commentaire?: string | null
          created_at?: string
          created_by: string
          id?: string
          jour: string
          motif: string
          profile_id: string
        }
        Update: {
          commentaire?: string | null
          created_at?: string
          created_by?: string
          id?: string
          jour?: string
          motif?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "absences_personnel_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "absences_personnel_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      actes: {
        Row: {
          code: string
          created_at: string
          duree_estimee_min: number | null
          id: string
          libelle: string
          specialite: string | null
        }
        Insert: {
          code: string
          created_at?: string
          duree_estimee_min?: number | null
          id?: string
          libelle: string
          specialite?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          duree_estimee_min?: number | null
          id?: string
          libelle?: string
          specialite?: string | null
        }
        Relationships: []
      }
      ai_suggestions: {
        Row: {
          accepted: boolean | null
          accepted_by: string | null
          created_at: string
          id: string
          input_summary: Json
          intervention_id: string | null
          latency_ms: number | null
          model_name: string
          model_version: string
          module: string
          output: Json
        }
        Insert: {
          accepted?: boolean | null
          accepted_by?: string | null
          created_at?: string
          id?: string
          input_summary: Json
          intervention_id?: string | null
          latency_ms?: number | null
          model_name: string
          model_version: string
          module: string
          output: Json
        }
        Update: {
          accepted?: boolean | null
          accepted_by?: string | null
          created_at?: string
          id?: string
          input_summary?: Json
          intervention_id?: string | null
          latency_ms?: number | null
          model_name?: string
          model_version?: string
          module?: string
          output?: Json
        }
        Relationships: [
          {
            foreignKeyName: "ai_suggestions_accepted_by_fkey"
            columns: ["accepted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_suggestions_intervention_id_fkey"
            columns: ["intervention_id"]
            isOneToOne: false
            referencedRelation: "interventions"
            referencedColumns: ["id"]
          },
        ]
      }
      alertes: {
        Row: {
          acquittee_at: string | null
          acquittee_par: string | null
          created_at: string
          destinataire_equipe_id: string | null
          destinataire_id: string | null
          destinataire_role: Database["public"]["Enums"]["app_role"] | null
          emetteur_id: string
          id: string
          intervention_id: string | null
          message: string
          severite: Database["public"]["Enums"]["alert_severity"]
        }
        Insert: {
          acquittee_at?: string | null
          acquittee_par?: string | null
          created_at?: string
          destinataire_equipe_id?: string | null
          destinataire_id?: string | null
          destinataire_role?: Database["public"]["Enums"]["app_role"] | null
          emetteur_id: string
          id?: string
          intervention_id?: string | null
          message: string
          severite?: Database["public"]["Enums"]["alert_severity"]
        }
        Update: {
          acquittee_at?: string | null
          acquittee_par?: string | null
          created_at?: string
          destinataire_equipe_id?: string | null
          destinataire_id?: string | null
          destinataire_role?: Database["public"]["Enums"]["app_role"] | null
          emetteur_id?: string
          id?: string
          intervention_id?: string | null
          message?: string
          severite?: Database["public"]["Enums"]["alert_severity"]
        }
        Relationships: [
          {
            foreignKeyName: "alertes_acquittee_par_fkey"
            columns: ["acquittee_par"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alertes_destinataire_equipe_id_fkey"
            columns: ["destinataire_equipe_id"]
            isOneToOne: false
            referencedRelation: "equipes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alertes_destinataire_id_fkey"
            columns: ["destinataire_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alertes_emetteur_id_fkey"
            columns: ["emetteur_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alertes_intervention_id_fkey"
            columns: ["intervention_id"]
            isOneToOne: false
            referencedRelation: "interventions"
            referencedColumns: ["id"]
          },
        ]
      }
      anomalies: {
        Row: {
          categorie: string
          declaree_at: string
          declaree_par: string
          description: string
          id: string
          intervention_id: string
          resolue_at: string | null
          resolue_par: string | null
          resolution: string | null
        }
        Insert: {
          categorie: string
          declaree_at?: string
          declaree_par: string
          description: string
          id?: string
          intervention_id: string
          resolue_at?: string | null
          resolue_par?: string | null
          resolution?: string | null
        }
        Update: {
          categorie?: string
          declaree_at?: string
          declaree_par?: string
          description?: string
          id?: string
          intervention_id?: string
          resolue_at?: string | null
          resolue_par?: string | null
          resolution?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "anomalies_declaree_par_fkey"
            columns: ["declaree_par"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "anomalies_intervention_id_fkey"
            columns: ["intervention_id"]
            isOneToOne: false
            referencedRelation: "interventions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "anomalies_resolue_par_fkey"
            columns: ["resolue_par"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          id: number
          new_data: Json | null
          old_data: Json | null
          record_id: string | null
          table_name: string
        }
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          id?: number
          new_data?: Json | null
          old_data?: Json | null
          record_id?: string | null
          table_name: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          id?: number
          new_data?: Json | null
          old_data?: Json | null
          record_id?: string | null
          table_name?: string
        }
        Relationships: []
      }
      autoclaves: {
        Row: {
          actif: boolean
          code: string
          created_at: string
          id: string
          modele: string | null
        }
        Insert: {
          actif?: boolean
          code: string
          created_at?: string
          id?: string
          modele?: string | null
        }
        Update: {
          actif?: boolean
          code?: string
          created_at?: string
          id?: string
          modele?: string | null
        }
        Relationships: []
      }
      blocs: {
        Row: {
          code: string
          created_at: string
          id: string
          nom: string | null
        }
        Insert: {
          code: string
          created_at?: string
          id?: string
          nom?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          nom?: string | null
        }
        Relationships: []
      }
      boite_instruments: {
        Row: {
          boite_id: string
          instrument_id: string
          quantite_attendue: number
        }
        Insert: {
          boite_id: string
          instrument_id: string
          quantite_attendue: number
        }
        Update: {
          boite_id?: string
          instrument_id?: string
          quantite_attendue?: number
        }
        Relationships: [
          {
            foreignKeyName: "boite_instruments_boite_id_fkey"
            columns: ["boite_id"]
            isOneToOne: false
            referencedRelation: "boites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "boite_instruments_instrument_id_fkey"
            columns: ["instrument_id"]
            isOneToOne: false
            referencedRelation: "instruments"
            referencedColumns: ["id"]
          },
        ]
      }
      boite_verification_lignes: {
        Row: {
          instrument_id: string
          present: boolean
          quantite_constatee: number
          verification_id: string
        }
        Insert: {
          instrument_id: string
          present?: boolean
          quantite_constatee?: number
          verification_id: string
        }
        Update: {
          instrument_id?: string
          present?: boolean
          quantite_constatee?: number
          verification_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "boite_verification_lignes_instrument_id_fkey"
            columns: ["instrument_id"]
            isOneToOne: false
            referencedRelation: "instruments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "boite_verification_lignes_verification_id_fkey"
            columns: ["verification_id"]
            isOneToOne: false
            referencedRelation: "boite_verifications"
            referencedColumns: ["id"]
          },
        ]
      }
      boite_verifications: {
        Row: {
          boite_id: string
          commentaire: string | null
          complete: boolean
          created_at: string
          id: string
          phase: Database["public"]["Enums"]["verif_phase"]
          verifie_par: string
        }
        Insert: {
          boite_id: string
          commentaire?: string | null
          complete?: boolean
          created_at?: string
          id?: string
          phase: Database["public"]["Enums"]["verif_phase"]
          verifie_par: string
        }
        Update: {
          boite_id?: string
          commentaire?: string | null
          complete?: boolean
          created_at?: string
          id?: string
          phase?: Database["public"]["Enums"]["verif_phase"]
          verifie_par?: string
        }
        Relationships: [
          {
            foreignKeyName: "boite_verifications_boite_id_fkey"
            columns: ["boite_id"]
            isOneToOne: false
            referencedRelation: "boites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "boite_verifications_verifie_par_fkey"
            columns: ["verifie_par"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      boites: {
        Row: {
          code: string
          created_at: string
          cycle_count: number
          date_expiration: string | null
          date_sterilisation: string | null
          emplacement: string | null
          etape_retraitement: "retour" | "predesinfection" | "lavage" | "controle" | null
          id: string
          libelle: string
          motif_indisponibilite: string | null
          numero_lot: string | null
          qr_hash: string
          statut: Database["public"]["Enums"]["box_status"]
          type: string | null
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          cycle_count?: number
          date_expiration?: string | null
          date_sterilisation?: string | null
          id?: string
          libelle: string
          numero_lot?: string | null
          qr_hash: string
          statut?: Database["public"]["Enums"]["box_status"]
          type?: string | null
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          cycle_count?: number
          date_expiration?: string | null
          date_sterilisation?: string | null
          id?: string
          libelle?: string
          numero_lot?: string | null
          qr_hash?: string
          statut?: Database["public"]["Enums"]["box_status"]
          type?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      checklist_oms: {
        Row: {
          complete: boolean
          created_at: string
          id: string
          intervention_id: string
          items: Json
          moment: string
          valide_at: string | null
          valide_par: string | null
        }
        Insert: {
          complete?: boolean
          created_at?: string
          id?: string
          intervention_id: string
          items?: Json
          moment: string
          valide_at?: string | null
          valide_par?: string | null
        }
        Update: {
          complete?: boolean
          created_at?: string
          id?: string
          intervention_id?: string
          items?: Json
          moment?: string
          valide_at?: string | null
          valide_par?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "checklist_oms_intervention_id_fkey"
            columns: ["intervention_id"]
            isOneToOne: false
            referencedRelation: "interventions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checklist_oms_valide_par_fkey"
            columns: ["valide_par"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      checklist_oms_items: {
        Row: {
          cle: string
          libelle_ar: string
          libelle_fr: string
          moment: string
          ordre: number
        }
        Insert: {
          cle: string
          libelle_ar: string
          libelle_fr: string
          moment: string
          ordre: number
        }
        Update: {
          cle?: string
          libelle_ar?: string
          libelle_fr?: string
          moment?: string
          ordre?: number
        }
        Relationships: []
      }
      checklists_securite: {
        Row: {
          acte_annule: boolean
          alerte_chirurgien: boolean
          commentaire: string | null
          created_at: string
          created_by: string
          id: string
          instrumentiste_prete: boolean
          intervention_id: string
          phase: Database["public"]["Enums"]["verif_phase"]
          probleme: boolean
          rien_a_signaler: boolean
          salle_prete: boolean
        }
        Insert: {
          acte_annule?: boolean
          alerte_chirurgien?: boolean
          commentaire?: string | null
          created_at?: string
          created_by: string
          id?: string
          instrumentiste_prete?: boolean
          intervention_id: string
          phase: Database["public"]["Enums"]["verif_phase"]
          probleme?: boolean
          rien_a_signaler?: boolean
          salle_prete?: boolean
        }
        Update: {
          acte_annule?: boolean
          alerte_chirurgien?: boolean
          commentaire?: string | null
          created_at?: string
          created_by?: string
          id?: string
          instrumentiste_prete?: boolean
          intervention_id?: string
          phase?: Database["public"]["Enums"]["verif_phase"]
          probleme?: boolean
          rien_a_signaler?: boolean
          salle_prete?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "checklists_securite_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checklists_securite_intervention_id_fkey"
            columns: ["intervention_id"]
            isOneToOne: false
            referencedRelation: "interventions"
            referencedColumns: ["id"]
          },
        ]
      }
      comptes_rendus: {
        Row: {
          contenu: Json
          created_at: string
          genere_at: string | null
          genere_par: string | null
          id: string
          intervention_id: string
          pdf_path: string | null
          valide_at: string | null
          valide_par: string | null
        }
        Insert: {
          contenu?: Json
          created_at?: string
          genere_at?: string | null
          genere_par?: string | null
          id?: string
          intervention_id: string
          pdf_path?: string | null
          valide_at?: string | null
          valide_par?: string | null
        }
        Update: {
          contenu?: Json
          created_at?: string
          genere_at?: string | null
          genere_par?: string | null
          id?: string
          intervention_id?: string
          pdf_path?: string | null
          valide_at?: string | null
          valide_par?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "comptes_rendus_genere_par_fkey"
            columns: ["genere_par"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comptes_rendus_intervention_id_fkey"
            columns: ["intervention_id"]
            isOneToOne: true
            referencedRelation: "interventions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comptes_rendus_valide_par_fkey"
            columns: ["valide_par"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      comptes_rendus_operatoires: {
        Row: {
          chirurgien_id: string
          intervention_id: string
          signe_at: string
          texte: string
        }
        Insert: {
          chirurgien_id: string
          intervention_id: string
          signe_at?: string
          texte: string
        }
        Update: {
          chirurgien_id?: string
          intervention_id?: string
          signe_at?: string
          texte?: string
        }
        Relationships: [
          {
            foreignKeyName: "comptes_rendus_operatoires_chirurgien_id_fkey"
            columns: ["chirurgien_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comptes_rendus_operatoires_intervention_id_fkey"
            columns: ["intervention_id"]
            isOneToOne: true
            referencedRelation: "interventions"
            referencedColumns: ["id"]
          },
        ]
      }
      consommables: {
        Row: {
          code: string
          created_at: string
          id: string
          libelle: string
          type: Database["public"]["Enums"]["consommable_type"]
          unite: string
        }
        Insert: {
          code: string
          created_at?: string
          id?: string
          libelle: string
          type: Database["public"]["Enums"]["consommable_type"]
          unite?: string
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          libelle?: string
          type?: Database["public"]["Enums"]["consommable_type"]
          unite?: string
        }
        Relationships: []
      }
      cycle_boites: {
        Row: {
          boite_id: string
          cycle_id: string
        }
        Insert: {
          boite_id: string
          cycle_id: string
        }
        Update: {
          boite_id?: string
          cycle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cycle_boites_boite_id_fkey"
            columns: ["boite_id"]
            isOneToOne: false
            referencedRelation: "boites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cycle_boites_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "cycles_autoclave"
            referencedColumns: ["id"]
          },
        ]
      }
      cycles_autoclave: {
        Row: {
          autoclave_id: string
          bi_statut: "en_attente" | "conforme" | "non_conforme" | null
          numero: number
          commentaire: string | null
          created_at: string
          debut: string
          duree_min: number | null
          fin: string | null
          id: string
          operateur_id: string
          pression_bar: number | null
          statut: Database["public"]["Enums"]["cycle_status"]
          temperature_c: number | null
          test_biologique: boolean | null
          validation_physico_chimique: boolean | null
        }
        Insert: {
          autoclave_id: string
          commentaire?: string | null
          created_at?: string
          debut?: string
          duree_min?: number | null
          fin?: string | null
          id?: string
          operateur_id: string
          pression_bar?: number | null
          statut?: Database["public"]["Enums"]["cycle_status"]
          temperature_c?: number | null
          test_biologique?: boolean | null
          validation_physico_chimique?: boolean | null
        }
        Update: {
          autoclave_id?: string
          commentaire?: string | null
          created_at?: string
          debut?: string
          duree_min?: number | null
          fin?: string | null
          id?: string
          operateur_id?: string
          pression_bar?: number | null
          statut?: Database["public"]["Enums"]["cycle_status"]
          temperature_c?: number | null
          test_biologique?: boolean | null
          validation_physico_chimique?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "cycles_autoclave_autoclave_id_fkey"
            columns: ["autoclave_id"]
            isOneToOne: false
            referencedRelation: "autoclaves"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cycles_autoclave_operateur_id_fkey"
            columns: ["operateur_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      documents_patient: {
        Row: {
          contenu: string
          created_at: string
          created_by: string
          id: string
          libelle: string | null
          mime: string
          patient_id: string
          taille: number
          type: string
        }
        Insert: {
          contenu: string
          created_at?: string
          created_by: string
          id?: string
          libelle?: string | null
          mime: string
          patient_id: string
          taille: number
          type: string
        }
        Update: {
          contenu?: string
          created_at?: string
          created_by?: string
          id?: string
          libelle?: string | null
          mime?: string
          patient_id?: string
          taille?: number
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "documents_patient_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_patient_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
        ]
      }
      equipes: {
        Row: {
          created_at: string
          id: string
          nom: string
        }
        Insert: {
          created_at?: string
          id?: string
          nom: string
        }
        Update: {
          created_at?: string
          id?: string
          nom?: string
        }
        Relationships: []
      }
      messages: {
        Row: {
          auteur_id: string
          boite_id: string | null
          corps: string
          created_at: string
          destinataire_id: string | null
          equipe_id: string | null
          id: string
          intervention_id: string | null
          lu_at: string | null
        }
        Insert: {
          auteur_id: string
          boite_id?: string | null
          corps: string
          created_at?: string
          destinataire_id?: string | null
          equipe_id?: string | null
          id?: string
          intervention_id?: string | null
          lu_at?: string | null
        }
        Update: {
          auteur_id?: string
          boite_id?: string | null
          corps?: string
          created_at?: string
          destinataire_id?: string | null
          equipe_id?: string | null
          id?: string
          intervention_id?: string | null
          lu_at?: string | null
        }
        Relationships: []
      }
      instrument_dessins: {
        Row: {
          contenu: string
          created_at: string
          instrument_id: string
          mime: string
          source: string
        }
        Insert: {
          contenu: string
          created_at?: string
          instrument_id: string
          mime: string
          source: string
        }
        Update: {
          contenu?: string
          created_at?: string
          instrument_id?: string
          mime?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "instrument_dessins_instrument_id_fkey"
            columns: ["instrument_id"]
            isOneToOne: true
            referencedRelation: "instruments"
            referencedColumns: ["id"]
          },
        ]
      }
      instrument_empreintes: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          instrument_id: string
          modele: string
          origine: string
          source: string | null
          vecteur: number[]
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          instrument_id: string
          modele: string
          origine?: string
          source?: string | null
          vecteur: number[]
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          instrument_id?: string
          modele?: string
          origine?: string
          source?: string | null
          vecteur?: number[]
        }
        Relationships: [
          {
            foreignKeyName: "instrument_empreintes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "instrument_empreintes_instrument_id_fkey"
            columns: ["instrument_id"]
            isOneToOne: false
            referencedRelation: "instruments"
            referencedColumns: ["id"]
          },
        ]
      }
      instruments: {
        Row: {
          categorie: string | null
          code: string
          created_at: string
          id: string
          libelle: string
        }
        Insert: {
          categorie?: string | null
          code: string
          created_at?: string
          id?: string
          libelle: string
        }
        Update: {
          categorie?: string | null
          code?: string
          created_at?: string
          id?: string
          libelle?: string
        }
        Relationships: []
      }
      intervention_boites: {
        Row: {
          boite_id: string
          intervention_id: string
          scanne_at: string | null
          scanne_par: string | null
          sterilite_confirmee: boolean
        }
        Insert: {
          boite_id: string
          intervention_id: string
          scanne_at?: string | null
          scanne_par?: string | null
          sterilite_confirmee?: boolean
        }
        Update: {
          boite_id?: string
          intervention_id?: string
          scanne_at?: string | null
          scanne_par?: string | null
          sterilite_confirmee?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "intervention_boites_boite_id_fkey"
            columns: ["boite_id"]
            isOneToOne: false
            referencedRelation: "boites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "intervention_boites_intervention_id_fkey"
            columns: ["intervention_id"]
            isOneToOne: false
            referencedRelation: "interventions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "intervention_boites_scanne_par_fkey"
            columns: ["scanne_par"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      intervention_consommables: {
        Row: {
          comptage_at: string | null
          comptage_par: string | null
          consommable_id: string
          created_at: string
          id: string
          intervention_id: string
          quantite_initiale: number
          quantite_restante: number | null
          quantite_sur_table: number | null
          quantite_utilisee: number | null
          updated_at: string
        }
        Insert: {
          comptage_at?: string | null
          comptage_par?: string | null
          consommable_id: string
          created_at?: string
          id?: string
          intervention_id: string
          quantite_initiale: number
          quantite_restante?: number | null
          quantite_sur_table?: number | null
          quantite_utilisee?: number | null
          updated_at?: string
        }
        Update: {
          comptage_at?: string | null
          comptage_par?: string | null
          consommable_id?: string
          created_at?: string
          id?: string
          intervention_id?: string
          quantite_initiale?: number
          quantite_restante?: number | null
          quantite_sur_table?: number | null
          quantite_utilisee?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "intervention_consommables_comptage_par_fkey"
            columns: ["comptage_par"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "intervention_consommables_consommable_id_fkey"
            columns: ["consommable_id"]
            isOneToOne: false
            referencedRelation: "consommables"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "intervention_consommables_intervention_id_fkey"
            columns: ["intervention_id"]
            isOneToOne: false
            referencedRelation: "interventions"
            referencedColumns: ["id"]
          },
        ]
      }
      intervention_consommations: {
        Row: {
          client_event_id: string
          consommable_id: string
          enregistre_at: string
          enregistre_par: string
          id: string
          intervention_id: string
          quantite: number
        }
        Insert: {
          client_event_id: string
          consommable_id: string
          enregistre_at?: string
          enregistre_par: string
          id?: string
          intervention_id: string
          quantite: number
        }
        Update: {
          client_event_id?: string
          consommable_id?: string
          enregistre_at?: string
          enregistre_par?: string
          id?: string
          intervention_id?: string
          quantite?: number
        }
        Relationships: [
          {
            foreignKeyName: "intervention_consommations_consommable_id_fkey"
            columns: ["consommable_id"]
            isOneToOne: false
            referencedRelation: "consommables"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "intervention_consommations_enregistre_par_fkey"
            columns: ["enregistre_par"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "intervention_consommations_intervention_id_fkey"
            columns: ["intervention_id"]
            isOneToOne: false
            referencedRelation: "interventions"
            referencedColumns: ["id"]
          },
        ]
      }
      interventions: {
        Row: {
          acte_id: string
          numero: number
          anesthesiste: string | null
          chirurgien_id: string | null
          created_at: string
          date_prevue: string
          duree_predite_min: number | null
          duree_prevue_min: number | null
          duree_reelle_min: number | null
          heure_debut: string | null
          heure_fin: string | null
          id: string
          instrumentiste_id: string | null
          instruments_supplementaires: string[]
          is_synthetic: boolean
          panseur_id: string | null
          patient_id: string
          position_patient: string | null
          salle_id: string | null
          score_asa: number | null
          statut: Database["public"]["Enums"]["intervention_status"]
          updated_at: string
          urgence: boolean
        }
        Insert: {
          acte_id: string
          anesthesiste?: string | null
          chirurgien_id?: string | null
          created_at?: string
          date_prevue: string
          duree_predite_min?: number | null
          duree_prevue_min?: number | null
          duree_reelle_min?: number | null
          heure_debut?: string | null
          heure_fin?: string | null
          id?: string
          instrumentiste_id?: string | null
          instruments_supplementaires?: string[]
          is_synthetic?: boolean
          panseur_id?: string | null
          patient_id: string
          position_patient?: string | null
          salle_id?: string | null
          score_asa?: number | null
          statut?: Database["public"]["Enums"]["intervention_status"]
          updated_at?: string
          urgence?: boolean
        }
        Update: {
          acte_id?: string
          anesthesiste?: string | null
          chirurgien_id?: string | null
          created_at?: string
          date_prevue?: string
          duree_predite_min?: number | null
          duree_prevue_min?: number | null
          duree_reelle_min?: number | null
          heure_debut?: string | null
          heure_fin?: string | null
          id?: string
          instrumentiste_id?: string | null
          instruments_supplementaires?: string[]
          is_synthetic?: boolean
          panseur_id?: string | null
          patient_id?: string
          position_patient?: string | null
          salle_id?: string | null
          score_asa?: number | null
          statut?: Database["public"]["Enums"]["intervention_status"]
          updated_at?: string
          urgence?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "interventions_acte_id_fkey"
            columns: ["acte_id"]
            isOneToOne: false
            referencedRelation: "actes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interventions_chirurgien_id_fkey"
            columns: ["chirurgien_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interventions_instrumentiste_id_fkey"
            columns: ["instrumentiste_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interventions_panseur_id_fkey"
            columns: ["panseur_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interventions_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interventions_salle_id_fkey"
            columns: ["salle_id"]
            isOneToOne: false
            referencedRelation: "salles"
            referencedColumns: ["id"]
          },
        ]
      }
      patients: {
        Row: {
          allergies: string[]
          created_at: string
          date_naissance: string | null
          id: string
          mrn: string
          nom: string
          prenom: string
          sexe: string | null
          updated_at: string
        }
        Insert: {
          allergies?: string[]
          created_at?: string
          date_naissance?: string | null
          id?: string
          mrn: string
          nom: string
          prenom: string
          sexe?: string | null
          updated_at?: string
        }
        Update: {
          allergies?: string[]
          created_at?: string
          date_naissance?: string | null
          id?: string
          mrn?: string
          nom?: string
          prenom?: string
          sexe?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          actif: boolean
          created_at: string
          equipe_id: string | null
          id: string
          matricule: string
          nom: string
          prenom: string
          role: Database["public"]["Enums"]["app_role"]
          service_id: string | null
          updated_at: string
        }
        Insert: {
          actif?: boolean
          created_at?: string
          equipe_id?: string | null
          id: string
          matricule: string
          nom: string
          prenom: string
          role: Database["public"]["Enums"]["app_role"]
          service_id?: string | null
          updated_at?: string
        }
        Update: {
          actif?: boolean
          created_at?: string
          equipe_id?: string | null
          id?: string
          matricule?: string
          nom?: string
          prenom?: string
          role?: Database["public"]["Enums"]["app_role"]
          service_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_equipe_id_fkey"
            columns: ["equipe_id"]
            isOneToOne: false
            referencedRelation: "equipes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      refus_cloture: {
        Row: {
          created_at: string
          created_by: string
          id: string
          intervention_id: string
          motif: string
        }
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          intervention_id: string
          motif: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          intervention_id?: string
          motif?: string
        }
        Relationships: [
          {
            foreignKeyName: "refus_cloture_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "refus_cloture_intervention_id_fkey"
            columns: ["intervention_id"]
            isOneToOne: false
            referencedRelation: "interventions"
            referencedColumns: ["id"]
          },
        ]
      }
      salles: {
        Row: {
          bloc_id: string | null
          code: string
          created_at: string
          id: string
          nom: string | null
          service_id: string | null
          statut: Database["public"]["Enums"]["room_status"]
          updated_at: string
        }
        Insert: {
          bloc_id?: string | null
          code: string
          created_at?: string
          id?: string
          nom?: string | null
          service_id?: string | null
          statut?: Database["public"]["Enums"]["room_status"]
          updated_at?: string
        }
        Update: {
          bloc_id?: string | null
          code?: string
          created_at?: string
          id?: string
          nom?: string | null
          service_id?: string | null
          statut?: Database["public"]["Enums"]["room_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "salles_bloc_id_fkey"
            columns: ["bloc_id"]
            isOneToOne: false
            referencedRelation: "blocs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salles_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      services: {
        Row: {
          chef_id: string | null
          created_at: string
          id: string
          nom: string
        }
        Insert: {
          chef_id?: string | null
          created_at?: string
          id?: string
          nom: string
        }
        Update: {
          chef_id?: string | null
          created_at?: string
          id?: string
          nom?: string
        }
        Relationships: [
          {
            foreignKeyName: "services_chef_id_fkey"
            columns: ["chef_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      traces_cycle: {
        Row: {
          contenu: string
          created_at: string
          created_by: string
          cycle_id: string
          id: string
          mime: string
          taille: number
        }
        Insert: {
          contenu: string
          created_at?: string
          created_by: string
          cycle_id: string
          id?: string
          mime: string
          taille: number
        }
        Update: {
          contenu?: string
          created_at?: string
          created_by?: string
          cycle_id?: string
          id?: string
          mime?: string
          taille?: number
        }
        Relationships: [
          {
            foreignKeyName: "traces_cycle_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "traces_cycle_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "cycles_autoclave"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      consommation_baseline: {
        Row: {
          acte_id: string | null
          consommable_id: string | null
          mediane: number | null
          observations: number | null
          q1: number | null
          q3: number | null
        }
        Relationships: [
          {
            foreignKeyName: "intervention_consommables_consommable_id_fkey"
            columns: ["consommable_id"]
            isOneToOne: false
            referencedRelation: "consommables"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interventions_acte_id_fkey"
            columns: ["acte_id"]
            isOneToOne: false
            referencedRelation: "actes"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      activite_recente: {
        Args: { p_limite?: number }
        Returns: {
          autoclave: string | null
          boite_code: string | null
          cycle_numero: number | null
          genre: string
          quand: string
        }[]
      }
      envoyer_message: {
        Args: {
          p_boite_id?: string
          p_corps: string
          p_destinataire_id?: string
          p_equipe_id?: string
          p_intervention_id?: string
        }
        Returns: Database["public"]["Tables"]["messages"]["Row"]
      }
      marquer_message_lu: { Args: { p_message_id: string }; Returns: undefined }
      ping: { Args: never; Returns: string }
      ajouter_document_patient: {
        Args: {
          p_contenu: string
          p_libelle: string
          p_mime: string
          p_patient_id: string
          p_type: string
        }
        Returns: string
      }
      alertes_ouvertes: {
        Args: { p_limit?: number }
        Returns: {
          acquittee_at: string
          created_at: string
          destinataire_role: Database["public"]["Enums"]["app_role"]
          id: string
          intervention_id: string
          message: string
          personnelle: boolean
          severite: Database["public"]["Enums"]["alert_severity"]
        }[]
      }
      annuler_absence: {
        Args: { p_jour: string; p_profile_id: string }
        Returns: undefined
      }
      assembler_compte_rendu: {
        Args: { p_intervention_id: string }
        Returns: Json
      }
      auth_role: {
        Args: never
        Returns: Database["public"]["Enums"]["app_role"]
      }
      close_intervention: {
        Args: { p_intervention_id: string }
        Returns: {
          acte_id: string
          anesthesiste: string | null
          chirurgien_id: string | null
          created_at: string
          date_prevue: string
          duree_predite_min: number | null
          duree_prevue_min: number | null
          duree_reelle_min: number | null
          heure_debut: string | null
          heure_fin: string | null
          id: string
          instrumentiste_id: string | null
          instruments_supplementaires: string[]
          is_synthetic: boolean
          panseur_id: string | null
          patient_id: string
          position_patient: string | null
          salle_id: string | null
          score_asa: number | null
          statut: Database["public"]["Enums"]["intervention_status"]
          updated_at: string
          urgence: boolean
        }
        SetofOptions: {
          from: "*"
          to: "interventions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      cloturer_cycle: {
        Args: {
          p_biologique: boolean
          p_commentaire?: string
          p_cycle_id: string
          p_physico: boolean
          p_pression?: number
          p_temperature?: number
        }
        Returns: {
          autoclave_id: string
          commentaire: string | null
          created_at: string
          debut: string
          duree_min: number | null
          fin: string | null
          id: string
          operateur_id: string
          pression_bar: number | null
          statut: Database["public"]["Enums"]["cycle_status"]
          temperature_c: number | null
          test_biologique: boolean | null
          validation_physico_chimique: boolean | null
        }
        SetofOptions: {
          from: "*"
          to: "cycles_autoclave"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      creer_boite: {
        Args: {
          p_code: string
          p_instruments: Json
          p_libelle: string
          p_type: string
        }
        Returns: {
          code: string
          created_at: string
          cycle_count: number
          date_expiration: string | null
          date_sterilisation: string | null
          id: string
          libelle: string
          numero_lot: string | null
          qr_hash: string
          statut: Database["public"]["Enums"]["box_status"]
          type: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "boites"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      creer_patient: {
        Args: {
          p_allergies?: string[]
          p_date_naissance: string
          p_mrn: string
          p_nom: string
          p_prenom: string
          p_sexe: string
        }
        Returns: {
          allergies: string[]
          created_at: string
          date_naissance: string | null
          id: string
          mrn: string
          nom: string
          prenom: string
          sexe: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "patients"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      custom_access_token_hook: { Args: { event: Json }; Returns: Json }
      cycles_non_conformes: {
        Args: never
        Returns: {
          autoclave: string
          biologique: boolean
          boites: number
          cas_exposes: number
          cycle_id: string
          debut: string
          physico: boolean
        }[]
      }
      declarer_anomalie: {
        Args: {
          p_categorie: string
          p_description: string
          p_intervention_id: string
        }
        Returns: {
          categorie: string
          declaree_at: string
          declaree_par: string
          description: string
          id: string
          intervention_id: string
          resolue_at: string | null
          resolue_par: string | null
          resolution: string | null
        }
        SetofOptions: {
          from: "*"
          to: "anomalies"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      declarer_consommables: {
        Args: { p_intervention_id: string; p_lignes: Json }
        Returns: {
          comptage_at: string | null
          comptage_par: string | null
          consommable_id: string
          created_at: string
          id: string
          intervention_id: string
          quantite_initiale: number
          quantite_restante: number | null
          quantite_sur_table: number | null
          quantite_utilisee: number | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "intervention_consommables"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      declarer_salle_propre: {
        Args: { p_salle_id: string }
        Returns: {
          bloc_id: string | null
          code: string
          created_at: string
          id: string
          nom: string | null
          service_id: string | null
          statut: Database["public"]["Enums"]["room_status"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "salles"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      demarrer_cycle: {
        Args: {
          p_autoclave_id: string
          p_boite_ids: string[]
          p_duree_min?: number
        }
        Returns: {
          autoclave_id: string
          commentaire: string | null
          created_at: string
          debut: string
          duree_min: number | null
          fin: string | null
          id: string
          operateur_id: string
          pression_bar: number | null
          statut: Database["public"]["Enums"]["cycle_status"]
          temperature_c: number | null
          test_biologique: boolean | null
          validation_physico_chimique: boolean | null
        }
        SetofOptions: {
          from: "*"
          to: "cycles_autoclave"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      duree_validite_sterilisation: { Args: never; Returns: string }
      enregistrer_checklist: {
        Args: {
          p_acte_annule?: boolean
          p_alerte_chirurgien?: boolean
          p_commentaire?: string
          p_instrumentiste_prete?: boolean
          p_intervention_id: string
          p_phase: Database["public"]["Enums"]["verif_phase"]
          p_probleme?: boolean
          p_rien_a_signaler?: boolean
          p_salle_prete?: boolean
        }
        Returns: {
          acte_annule: boolean
          alerte_chirurgien: boolean
          commentaire: string | null
          created_at: string
          created_by: string
          id: string
          instrumentiste_prete: boolean
          intervention_id: string
          phase: Database["public"]["Enums"]["verif_phase"]
          probleme: boolean
          rien_a_signaler: boolean
          salle_prete: boolean
        }
        SetofOptions: {
          from: "*"
          to: "checklists_securite"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      enregistrer_checklist_oms: {
        Args: { p_intervention_id: string; p_items: Json; p_moment: string }
        Returns: {
          complete: boolean
          created_at: string
          id: string
          intervention_id: string
          items: Json
          moment: string
          valide_at: string | null
          valide_par: string | null
        }
        SetofOptions: {
          from: "*"
          to: "checklist_oms"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      enregistrer_comptage_final: {
        Args: { p_intervention_id: string; p_lignes: Json }
        Returns: {
          comptage_at: string | null
          comptage_par: string | null
          consommable_id: string
          created_at: string
          id: string
          intervention_id: string
          quantite_initiale: number
          quantite_restante: number | null
          quantite_sur_table: number | null
          quantite_utilisee: number | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "intervention_consommables"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      enregistrer_consommation: {
        Args: {
          p_client_event_id: string
          p_consommable_id: string
          p_intervention_id: string
          p_quantite: number
        }
        Returns: number
      }
      enregistrer_empreinte: {
        Args: { p_instrument_id: string; p_modele: string; p_vecteur: number[] }
        Returns: string
      }
      enregistrer_temps_operatoire: {
        Args: { p_heure?: string; p_intervention_id: string; p_moment: string }
        Returns: {
          acte_id: string
          anesthesiste: string | null
          chirurgien_id: string | null
          created_at: string
          date_prevue: string
          duree_predite_min: number | null
          duree_prevue_min: number | null
          duree_reelle_min: number | null
          heure_debut: string | null
          heure_fin: string | null
          id: string
          instrumentiste_id: string | null
          instruments_supplementaires: string[]
          is_synthetic: boolean
          panseur_id: string | null
          patient_id: string
          position_patient: string | null
          salle_id: string | null
          score_asa: number | null
          statut: Database["public"]["Enums"]["intervention_status"]
          updated_at: string
          urgence: boolean
        }
        SetofOptions: {
          from: "*"
          to: "interventions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      envoyer_remarque: {
        Args: {
          p_destinataires: Database["public"]["Enums"]["app_role"][]
          p_equipes?: string[]
          p_intervention_id: string
          p_message: string
          p_severite?: Database["public"]["Enums"]["alert_severity"]
        }
        Returns: {
          acquittee_at: string | null
          acquittee_par: string | null
          created_at: string
          destinataire_equipe_id: string | null
          destinataire_id: string | null
          destinataire_role: Database["public"]["Enums"]["app_role"] | null
          emetteur_id: string
          id: string
          intervention_id: string | null
          message: string
          severite: Database["public"]["Enums"]["alert_severity"]
        }[]
        SetofOptions: {
          from: "*"
          to: "alertes"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      equipe_disponible: {
        Args: never
        Returns: {
          id: string
          matricule: string
          nom: string
          prenom: string
          role: Database["public"]["Enums"]["app_role"]
        }[]
      }
      evaluer_comptage: {
        Args: { p_intervention_id: string }
        Returns: {
          anormal: boolean
          borne_haute: number
          consommable_id: string
          libelle: string
          mediane: number
          observations: number
          utilise: number
        }[]
      }
      has_role: {
        Args: { roles: Database["public"]["Enums"]["app_role"][] }
        Returns: boolean
      }
      is_admin: { Args: never; Returns: boolean }
      is_care_team: { Args: never; Returns: boolean }
      joindre_trace_cycle: {
        Args: { p_contenu: string; p_cycle_id: string; p_mime: string }
        Returns: string
      }
      journaliser_reconnaissance: {
        Args: {
          p_instrument_id?: string
          p_latency_ms?: number
          p_modele: string
          p_propositions: Json
        }
        Returns: undefined
      }
      journaliser_suggestion: {
        Args: {
          p_accepted?: boolean
          p_input: Json
          p_intervention_id: string
          p_module: string
          p_output: Json
        }
        Returns: {
          accepted: boolean | null
          accepted_by: string | null
          created_at: string
          id: string
          input_summary: Json
          intervention_id: string | null
          latency_ms: number | null
          model_name: string
          model_version: string
          module: string
          output: Json
        }
        SetofOptions: {
          from: "*"
          to: "ai_suggestions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      marquer_absence: {
        Args: {
          p_commentaire?: string
          p_jour: string
          p_motif: string
          p_profile_id: string
        }
        Returns: {
          commentaire: string | null
          created_at: string
          created_by: string
          id: string
          jour: string
          motif: string
          profile_id: string
        }
        SetofOptions: {
          from: "*"
          to: "absences_personnel"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      mon_equipe: { Args: never; Returns: string }
      oublier_empreintes: { Args: { p_instrument_id: string }; Returns: number }
      patients_exposes_au_cycle: {
        Args: { p_cycle_id: string }
        Returns: {
          boite_code: string
          date_intervention: string
          intervention_id: string
          mrn: string
          nom: string
          patient_id: string
          prenom: string
        }[]
      }
      planifier_intervention: {
        Args: {
          p_acte_id: string
          p_chirurgien_id?: string
          p_date_prevue: string
          p_duree_prevue_min?: number
          p_instrumentiste_id?: string
          p_panseur_id?: string
          p_patient_id: string
          p_salle_id: string
          p_score_asa?: number
          p_urgence?: boolean
        }
        Returns: {
          acte_id: string
          anesthesiste: string | null
          chirurgien_id: string | null
          created_at: string
          date_prevue: string
          duree_predite_min: number | null
          duree_prevue_min: number | null
          duree_reelle_min: number | null
          heure_debut: string | null
          heure_fin: string | null
          id: string
          instrumentiste_id: string | null
          instruments_supplementaires: string[]
          is_synthetic: boolean
          panseur_id: string | null
          patient_id: string
          position_patient: string | null
          salle_id: string | null
          score_asa: number | null
          statut: Database["public"]["Enums"]["intervention_status"]
          updated_at: string
          urgence: boolean
        }
        SetofOptions: {
          from: "*"
          to: "interventions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      prendre_poste: {
        Args: { p_intervention_id: string; p_poste: string }
        Returns: {
          acte_id: string
          anesthesiste: string | null
          chirurgien_id: string | null
          created_at: string
          date_prevue: string
          duree_predite_min: number | null
          duree_prevue_min: number | null
          duree_reelle_min: number | null
          heure_debut: string | null
          heure_fin: string | null
          id: string
          instrumentiste_id: string | null
          instruments_supplementaires: string[]
          is_synthetic: boolean
          panseur_id: string | null
          patient_id: string
          position_patient: string | null
          salle_id: string | null
          score_asa: number | null
          statut: Database["public"]["Enums"]["intervention_status"]
          updated_at: string
          urgence: boolean
        }
        SetofOptions: {
          from: "*"
          to: "interventions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      rechercher: {
        Args: { p_q: string }
        Returns: {
          detail: string
          genre: string
          id: string
          lien: string
          titre: string
        }[]
      }
      recommandations_intervention: {
        Args: { p_intervention_id: string }
        Returns: Json
      }
      resoudre_anomalie: {
        Args: { p_anomalie_id: string; p_resolution: string }
        Returns: {
          categorie: string
          declaree_at: string
          declaree_par: string
          description: string
          id: string
          intervention_id: string
          resolue_at: string | null
          resolue_par: string | null
          resolution: string | null
        }
        SetofOptions: {
          from: "*"
          to: "anomalies"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      sans_accents: { Args: { p_texte: string }; Returns: string }
      scanner_boite_intervention: {
        Args: { p_intervention_id: string; p_qr_hash: string }
        Returns: {
          code: string
          created_at: string
          cycle_count: number
          date_expiration: string | null
          date_sterilisation: string | null
          id: string
          libelle: string
          numero_lot: string | null
          qr_hash: string
          statut: Database["public"]["Enums"]["box_status"]
          type: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "boites"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      signaler_refus_cloture: {
        Args: { p_intervention_id: string; p_motif: string }
        Returns: undefined
      }
      signer_compte_rendu_operatoire: {
        Args: { p_intervention_id: string; p_texte: string }
        Returns: {
          chirurgien_id: string
          intervention_id: string
          signe_at: string
          texte: string
        }
        SetofOptions: {
          from: "*"
          to: "comptes_rendus_operatoires"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      statistiques_bloc: {
        Args: { p_jours?: number }
        Returns: {
          activite: Json
          duree_mediane_min: number
          prediction_ecart_min: number
          prediction_n: number
          taux_occupation: number
        }[]
      }
      statistiques_pilote: {
        Args: {
          p_debut: string
          p_fin: string
          p_inclure_synthetiques?: boolean
        }
        Returns: Json
      }
      tableau_de_bord: {
        Args: never
        Returns: {
          alertes_ouvertes: number
          boites_en_sterilisation: number
          boites_perimees: number
          boites_steriles: number
          boites_utilisees: number
          cycles_en_cours: number
          interventions_annulees: number
          interventions_en_cours: number
          interventions_jour: number
          interventions_terminees: number
          salles_occupees: number
          salles_total: number
          signal_acte_annule: number
          signal_alerte_chirurgien: number
          signal_probleme: number
        }[]
      }
      valider_compte_rendu: {
        Args: { p_contenu: Json; p_intervention_id: string }
        Returns: {
          contenu: Json
          created_at: string
          genere_at: string | null
          genere_par: string | null
          id: string
          intervention_id: string
          pdf_path: string | null
          valide_at: string | null
          valide_par: string | null
        }
        SetofOptions: {
          from: "*"
          to: "comptes_rendus"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      verifier_boite: {
        Args: {
          p_boite_id: string
          p_commentaire?: string
          p_lignes: Json
          p_phase: Database["public"]["Enums"]["verif_phase"]
        }
        Returns: {
          boite_id: string
          commentaire: string | null
          complete: boolean
          created_at: string
          id: string
          phase: Database["public"]["Enums"]["verif_phase"]
          verifie_par: string
        }
        SetofOptions: {
          from: "*"
          to: "boite_verifications"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      verifier_cloture: {
        Args: { p_intervention_id: string }
        Returns: undefined
      }
      verifier_comptage_reconcilie: {
        Args: { p_intervention_id: string }
        Returns: undefined
      }
      vigilances: {
        Args: never
        Returns: {
          echeance: string
          genre: string
          intervention_id: string
          message: string
          salle_id: string
          severite: Database["public"]["Enums"]["alert_severity"]
        }[]
      }
    }
    Enums: {
      alert_severity: "info" | "warning" | "critique"
      app_role:
        | "chef_service"
        | "surveillant"
        | "chirurgien"
        | "instrumentiste"
        | "panseur"
        | "agent_sterilisation"
        | "resident"
      box_status:
        | "en_composition"
        | "a_steriliser"
        | "en_cours_sterilisation"
        | "sterile"
        | "en_utilisation"
        | "contamine"
        | "perime"
        | "en_attente_liberation"
        | "indisponible"
      consommable_type: "compresse" | "champ" | "prothese" | "autre" | "aiguille" | "lame"
      cycle_status: "en_cours" | "termine" | "echec"
      intervention_status:
        | "planifiee"
        | "patient_pret"
        | "en_cours"
        | "terminee"
        | "annulee"
      room_status: "libre" | "occupee" | "nettoyage" | "maintenance"
      verif_phase:
        | "avant_sterilisation"
        | "avant_intervention"
        | "apres_intervention"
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
      alert_severity: ["info", "warning", "critique"],
      app_role: [
        "chef_service",
        "surveillant",
        "chirurgien",
        "instrumentiste",
        "panseur",
        "agent_sterilisation",
        "resident",
      ],
      box_status: [
        "en_composition",
        "a_steriliser",
        "en_cours_sterilisation",
        "sterile",
        "en_utilisation",
        "contamine",
        "perime",
      ],
      consommable_type: ["compresse", "champ", "prothese", "autre"],
      cycle_status: ["en_cours", "termine", "echec"],
      intervention_status: [
        "planifiee",
        "patient_pret",
        "en_cours",
        "terminee",
        "annulee",
      ],
      room_status: ["libre", "occupee", "nettoyage", "maintenance"],
      verif_phase: [
        "avant_sterilisation",
        "avant_intervention",
        "apres_intervention",
      ],
    },
  },
} as const
