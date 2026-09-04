/**
 * Bilingual strings, French and Arabic.
 *
 * Tunisian hospital staff work in both languages, and clinical software that only
 * speaks French quietly excludes part of the team. French is the default because it
 * is the working language of Tunisian surgical documentation.
 *
 * `fr` is the source of truth for the key set; `ar` is typed against it, so omitting
 * a translation is a compile error rather than an empty label discovered in an
 * operating room.
 */

export const fr = {
  // Identity
  appName: 'BlocNova',
  appTagline: 'Excellence au bloc opératoire',

  // Authentication
  authIdentifier: 'Identifiant médical',
  authIdentifierHint: 'ex : BN-10492',
  authAccessCode: "Code d'accès",
  authSignIn: 'Vérification & connexion',
  authServerConnected: 'Serveur connecté',
  authServerUnreachable: 'Serveur injoignable',
  authBrandPoint1: 'Traçabilité complète des plateaux, du montage au patient',
  authBrandPoint2: 'Double contrôle du comptage avant toute clôture',
  authBrandPoint3: 'Rappel sanitaire immédiat en cas de cycle non conforme',
  authSignOut: 'Déconnexion',
  authInvalidCredentials: "Identifiant ou code d'accès incorrect",

  // Roles
  roleChefService: 'Chef de service',
  roleSurveillant: 'Surveillant',
  roleChirurgien: 'Chirurgien',
  roleInstrumentiste: 'Instrumentiste',
  rolePanseur: 'Panseur',
  roleAgentSterilisation: 'Agent de stérilisation',

  // Navigation
  navDashboard: 'Tableau de bord',
  navSterilisation: 'Stérilisation',
  navInterventions: 'Interventions',
  navAgenda: 'Programme',
  navSupervision: 'Supervision',
  navSettings: 'Paramètres',

  // Connectivity — staff must always know whether their data has actually been saved.
  syncConnected: 'Système connecté',
  syncOffline: 'Hors ligne',
  syncPending: 'Modifications en attente de synchronisation',
  syncPendingCount: '{{count}} modification(s) en attente',

  // Shared actions
  actionConfirm: 'Confirmer',
  actionCancel: 'Annuler',
  actionValidate: 'Valider',
  actionRetry: 'Réessayer',
  actionBack: 'Retour',

  // Shared states
  stateLoading: 'Chargement…',
  stateEmpty: 'Aucune donnée',
  stateError: 'Une erreur est survenue',

  // Modules not yet built. Says so plainly rather than showing an empty list
  // that staff might read as "there is nothing scheduled today".
  modulePending: 'Module en préparation',
  modulePendingDetail: 'Cette section sera disponible dans une phase ultérieure.',

  // Sterilisation — tray lifecycle states, in the order a tray travels.
  boxEnComposition: 'En composition',
  boxASteriliser: 'À stériliser',
  boxEnCoursSterilisation: 'En cours de stérilisation',
  boxSterile: 'Stérile',
  boxEnUtilisation: 'En utilisation',
  boxContamine: 'Contaminé',
  boxPerime: 'Périmé',

  sterilTrays: 'Boîtes',
  sterilCycles: 'Cycles autoclave',
  sterilNewTray: 'Nouvelle boîte',
  sterilTrayCode: 'Code de la boîte',
  sterilTrayLabel: 'Libellé',
  sterilTrayType: 'Spécialité',
  sterilInstruments: 'Instruments',
  sterilExpectedQty: 'Quantité attendue',
  sterilObservedQty: 'Quantité constatée',
  sterilCycleCount: 'Cycles subis',
  sterilSterilisedOn: 'Dernière stérilisation',
  sterilExpiresOn: "Date d'expiration",
  sterilExpiresInDays: 'Expire dans {{count}} j',
  sterilExpired: 'Périmé',

  sterilVerify: 'Vérifier la boîte',
  sterilVerifyIntro: 'Confirmez chaque instrument avant de valider la stérilisation.',
  // Shown while the matrix is incomplete. Phrased as what remains, not as a
  // refusal, because the operator is mid-task rather than making a mistake.
  sterilVerifyRemaining: '{{count}} instrument(s) restant(s) à confirmer',
  sterilVerifyValidate: 'Valider la vérification',
  sterilVerifyDone: 'Vérification enregistrée',

  sterilStartCycle: 'Démarrer un cycle',
  sterilCloseCycle: 'Clôturer le cycle',
  sterilAutoclave: 'Autoclave',
  sterilSelectTrays: 'Boîtes à stériliser',
  sterilIndicatorPhysico: 'Contrôle physico-chimique',
  sterilIndicatorBio: 'Test biologique',
  // Both releases are required. Stated up front so a failed load is understood
  // as expected behaviour rather than a malfunction.
  sterilIndicatorHelp: 'Les deux contrôles doivent être conformes pour libérer la charge.',
  sterilTemperature: 'Température (°C)',
  sterilPressure: 'Pression (bar)',
  sterilCycleRunning: 'En cours',
  sterilCycleDone: 'Conforme',
  sterilCycleFailed: 'Non conforme',
  sterilNoTraysReady: 'Aucune boîte prête à stériliser.',

  // Interventions
  interToday: 'Programme du jour',
  interNoneToday: "Aucune intervention programmée aujourd'hui.",
  interUrgent: 'Urgence',
  interRoom: 'Salle',
  interAsa: 'Score ASA',
  interStatusPlanifiee: 'Planifiée',
  interStatusPatientPret: 'Patient prêt',
  interStatusEnCours: 'En cours',
  interStatusTerminee: 'Terminée',
  interStatusAnnulee: 'Annulée',

  // Before the intervention
  preopIdentity: "Vérification d'identité",
  preopIdentityIntro: "Confirmez le patient et l'acte avant toute manipulation.",
  preopIdentityConfirm: 'Identité confirmée',
  preopTrays: 'Plateaux',
  preopScan: 'Scanner un plateau',
  preopScanHint: 'Cadrez le QR du plateau',
  preopScanValidate: 'Valider le code',
  preopScanManual: 'Code QR du plateau',
  preopScanManualHint: 'Collez la valeur du QR',
  preopCameraPermission: "L'accès à la caméra est nécessaire pour scanner les plateaux.",
  preopNoTrays: 'Aucun plateau scanné.',
  preopSterileConfirmed: 'Stérilité confirmée',
  preopConsumables: 'Consommables ouverts',
  preopConsumablesIntro: "Déclarez les quantités ouvertes avant l'intervention.",
  preopDeclare: 'Déclarer les consommables',
  preopChecklist: 'Checklist de sécurité',
  preopPatientReady: 'Patient prêt',
  preopStartOp: "Démarrer l'intervention",

  checklistSalle: 'Salle prête',
  checklistInstrumentiste: 'Instrumentiste prête',
  checklistProbleme: 'Problème',
  checklistAlerte: 'Alerte chirurgien',
  checklistAnnule: 'Acte annulé',
  checklistRAS: 'Rien à signaler',
  checklistComment: 'Commentaire',
  checklistSave: 'Enregistrer la checklist',

  // During the intervention
  perOpTitle: "Pendant l'intervention",
  perOpTap: 'Appuyez pour ajouter une unité',
  perOpTotal: 'Total',
  perOpRecent: 'Derniers enregistrements',
  perOpUndo: 'Corriger (-1)',
  perOpOpen: "Suivi per-opératoire",

  // Closure
  closureTitle: "Fin d'intervention",
  closureOpen: 'Clôture',
  closureRemaining: 'Quantité restante',
  closureUsed: 'Utilisé',
  closureTypical: 'Habituel',
  closureLogged: 'Journalisé',
  closureSaveCounts: 'Enregistrer le comptage',
  closureClose: "Clôturer l'intervention",
  closureAbnormal: 'Écart inhabituel — recomptage conseillé',
  closureNoBaseline: 'Historique insuffisant pour comparer',
  // Stated on screen, not only in the report: the system advises, the team decides.
  closureAdvisory: 'Contrôle indicatif. Le comptage physique fait foi.',
  closureObservations: '{{count}} cas comparables',

  // Alerts — the surgeon's takeover screen
  alertTitle: 'ALERTE BLOC',
  alertAcknowledge: 'Acquitter',
  alertNone: 'Aucune alerte',

  // Agenda — the surgeon's day
  agendaPredicted: 'Durée prédite',
  agendaCatalogue: 'Estimation catalogue',
  agendaFactors: 'Facteurs',
  agendaModelQuality: 'Erreur moyenne {{mae}} min contre {{baseline}} min pour le catalogue',
  agendaNoPrediction: 'Acte non couvert par le modèle',
  agendaAdvisory: 'Estimation indicative, fondée sur les cas passés.',

  // Supervision — the surveillant's live grid
  supRooms: 'Salles',
  supRoomLibre: 'Libre',
  supRoomOccupee: 'Occupée',
  supRoomNettoyage: 'Nettoyage',
  supRoomMaintenance: 'Maintenance',
  supQueue: 'File patients',
  supWaiting: 'En attente',
  supInProgress: 'En cours',
  supDone: 'Terminé',
  supTeam: 'Équipe',
  supNoCase: 'Aucune intervention',
  supTotalToday: "Interventions aujourd'hui",

  // Dashboard telemetry
  dashToday: "Interventions aujourd'hui",
  dashRunning: 'En cours',
  dashDone: 'Terminées',
  dashCancelled: 'Annulées',
  dashRooms: 'Salles occupées',
  dashCycles: 'Cycles en cours',
  dashSterile: 'Boîtes stériles',
  dashExpired: 'Boîtes périmées',
  dashActivity: 'Activité du bloc',
  dashActivityCases: 'interventions par jour',
  dashModel: 'Modèle de durée',
  dashModelError: "Écart médian à la durée prévue",
  dashModelBasis: 'mesuré sur {{n}} interventions clôturées',
  dashMedianDuration: 'Durée médiane',
  dashOccupancy: 'Salles utilisées',
  dashMinutes: 'min',
  dashAlerts: 'Alertes ouvertes',

  // Sanitary recall
  recallTitle: 'Rappel sanitaire',
  recallIntro: "Un cycle non conforme peut être découvert après l'utilisation des plateaux. Cette page identifie les patients exposés.",
  recallNoFailure: 'Aucun cycle non conforme.',
  recallExposed: 'Patients exposés',
  recallTrays: 'Plateaux',
  recallPhysico: 'Physico-chimique',
  recallBio: 'Biologique',
  recallConform: 'Conforme',
  recallFailed: 'Non conforme',
  recallShowPatients: 'Voir les patients exposés',
  recallWindow: "L'exposition s'arrête au retraitement du plateau.",

  // Operative report
  reportTitle: 'Compte-rendu opératoire',
  reportOpen: 'Compte-rendu',
  reportSign: 'Valider et signer',
  reportSigned: 'Compte-rendu validé',
  reportExport: 'Exporter en PDF',
  reportNotClosed: "L'intervention doit être clôturée avant de générer le compte-rendu.",
  reportPreview: 'Aperçu',
  reportDeterministic: 'Document généré à partir des données enregistrées. Aucune saisie libre.',

  // Settings
  settingsAccount: 'Compte',
  settingsSaved: 'Enregistré',
  settingsServerInvalid: 'Adresse invalide',
  settingsLanguage: 'Langue',
  settingsServerAddress: 'Adresse du serveur',
  settingsServerHint: 'ex : http://192.168.1.50:8000',
} as const;

export type TranslationKey = keyof typeof fr;

export const ar: Record<TranslationKey, string> = {
  appName: 'بلوك نوفا',
  appTagline: 'التميز في جناح الجراحة',

  authIdentifier: 'المعرف الطبي',
  authIdentifierHint: 'مثال: BN-10492',
  authAccessCode: 'رمز الدخول',
  authSignIn: 'التحقق وتسجيل الدخول',
  authServerConnected: 'الخادم متصل',
  authServerUnreachable: 'تعذر الوصول إلى الخادم',
  authBrandPoint1: 'تتبع كامل للعلب، من التركيب إلى المريض',
  authBrandPoint2: 'تحقق مزدوج من الجرد قبل أي إقفال',
  authBrandPoint3: 'استدعاء صحي فوري عند دورة غير مطابقة',
  authSignOut: 'تسجيل الخروج',
  authInvalidCredentials: 'المعرف أو رمز الدخول غير صحيح',

  roleChefService: 'رئيس القسم',
  roleSurveillant: 'المشرف',
  roleChirurgien: 'الجراح',
  roleInstrumentiste: 'مساعد الجراح',
  rolePanseur: 'الممرض المضمد',
  roleAgentSterilisation: 'عون التعقيم',

  navDashboard: 'لوحة القيادة',
  navSterilisation: 'التعقيم',
  navInterventions: 'العمليات',
  navAgenda: 'البرنامج',
  navSupervision: 'الإشراف',
  navSettings: 'الإعدادات',

  syncConnected: 'النظام متصل',
  syncOffline: 'غير متصل',
  syncPending: 'تعديلات في انتظار المزامنة',
  syncPendingCount: '{{count}} تعديل في الانتظار',

  actionConfirm: 'تأكيد',
  actionCancel: 'إلغاء',
  actionValidate: 'تثبيت',
  actionRetry: 'إعادة المحاولة',
  actionBack: 'رجوع',

  stateLoading: 'جاري التحميل…',
  stateEmpty: 'لا توجد بيانات',
  stateError: 'حدث خطأ',

  modulePending: 'وحدة قيد الإعداد',
  modulePendingDetail: 'سيكون هذا القسم متاحًا في مرحلة لاحقة.',

  boxEnComposition: 'قيد التركيب',
  boxASteriliser: 'في انتظار التعقيم',
  boxEnCoursSterilisation: 'قيد التعقيم',
  boxSterile: 'معقّم',
  boxEnUtilisation: 'قيد الاستعمال',
  boxContamine: 'ملوّث',
  boxPerime: 'منتهي الصلاحية',

  sterilTrays: 'الصناديق',
  sterilCycles: 'دورات المعقّم',
  sterilNewTray: 'صندوق جديد',
  sterilTrayCode: 'رمز الصندوق',
  sterilTrayLabel: 'التسمية',
  sterilTrayType: 'الاختصاص',
  sterilInstruments: 'الأدوات',
  sterilExpectedQty: 'الكمية المتوقعة',
  sterilObservedQty: 'الكمية المسجّلة',
  sterilCycleCount: 'عدد الدورات',
  sterilSterilisedOn: 'آخر تعقيم',
  sterilExpiresOn: 'تاريخ انتهاء الصلاحية',
  sterilExpiresInDays: 'تنتهي الصلاحية خلال {{count}} يوم',
  sterilExpired: 'منتهي الصلاحية',

  sterilVerify: 'التحقق من الصندوق',
  sterilVerifyIntro: 'أكّد كل أداة قبل المصادقة على التعقيم.',
  sterilVerifyRemaining: 'بقيت {{count}} أداة للتأكيد',
  sterilVerifyValidate: 'المصادقة على التحقق',
  sterilVerifyDone: 'تم تسجيل التحقق',

  sterilStartCycle: 'بدء دورة',
  sterilCloseCycle: 'إنهاء الدورة',
  sterilAutoclave: 'المعقّم',
  sterilSelectTrays: 'الصناديق المراد تعقيمها',
  sterilIndicatorPhysico: 'المراقبة الفيزيائية الكيميائية',
  sterilIndicatorBio: 'الاختبار البيولوجي',
  sterilIndicatorHelp: 'يجب أن تكون المراقبتان مطابقتين لتحرير الحمولة.',
  sterilTemperature: 'الحرارة (°م)',
  sterilPressure: 'الضغط (بار)',
  sterilCycleRunning: 'قيد التنفيذ',
  sterilCycleDone: 'مطابق',
  sterilCycleFailed: 'غير مطابق',
  sterilNoTraysReady: 'لا يوجد صندوق جاهز للتعقيم.',

  interToday: 'برنامج اليوم',
  interNoneToday: 'لا توجد عملية مبرمجة اليوم.',
  interUrgent: 'حالة مستعجلة',
  interRoom: 'القاعة',
  interAsa: 'مؤشر ASA',
  interStatusPlanifiee: 'مبرمجة',
  interStatusPatientPret: 'المريض جاهز',
  interStatusEnCours: 'قيد التنفيذ',
  interStatusTerminee: 'منتهية',
  interStatusAnnulee: 'ملغاة',

  preopIdentity: 'التحقق من الهوية',
  preopIdentityIntro: 'أكّد المريض والعملية قبل أي تدخل.',
  preopIdentityConfirm: 'تم تأكيد الهوية',
  preopTrays: 'الصناديق',
  preopScan: 'مسح صندوق',
  preopScanHint: 'وجّه الكاميرا نحو رمز الصندوق',
  preopScanValidate: 'تأكيد الرمز',
  preopScanManual: 'رمز QR للصندوق',
  preopScanManualHint: 'الصق قيمة الرمز',
  preopCameraPermission: 'يلزم الوصول إلى الكاميرا لمسح الصناديق.',
  preopNoTrays: 'لم يتم مسح أي صندوق.',
  preopSterileConfirmed: 'تم تأكيد التعقيم',
  preopConsumables: 'المستهلكات المفتوحة',
  preopConsumablesIntro: 'صرّح بالكميات المفتوحة قبل العملية.',
  preopDeclare: 'تسجيل المستهلكات',
  preopChecklist: 'قائمة التحقق من السلامة',
  preopPatientReady: 'المريض جاهز',
  preopStartOp: 'بدء العملية',

  checklistSalle: 'القاعة جاهزة',
  checklistInstrumentiste: 'مساعد الجراح جاهز',
  checklistProbleme: 'مشكل',
  checklistAlerte: 'تنبيه الجراح',
  checklistAnnule: 'العملية ملغاة',
  checklistRAS: 'لا شيء للإبلاغ عنه',
  checklistComment: 'ملاحظة',
  checklistSave: 'حفظ قائمة التحقق',

  perOpTitle: 'أثناء العملية',
  perOpTap: 'اضغط لإضافة وحدة',
  perOpTotal: 'المجموع',
  perOpRecent: 'آخر التسجيلات',
  perOpUndo: 'تصحيح (-1)',
  perOpOpen: 'المتابعة أثناء العملية',

  closureTitle: 'نهاية العملية',
  closureOpen: 'الإقفال',
  closureRemaining: 'الكمية المتبقية',
  closureUsed: 'المستعمل',
  closureTypical: 'المعتاد',
  closureLogged: 'المسجّل',
  closureSaveCounts: 'حفظ الجرد',
  closureClose: 'إقفال العملية',
  closureAbnormal: 'فارق غير معتاد — يُنصح بإعادة العد',
  closureNoBaseline: 'لا يوجد تاريخ كافٍ للمقارنة',
  closureAdvisory: 'مراقبة إرشادية. العد اليدوي هو المرجع.',
  closureObservations: '{{count}} حالة مماثلة',

  alertTitle: 'إنذار الجناح',
  alertAcknowledge: 'إقرار بالاستلام',
  alertNone: 'لا توجد إنذارات',

  agendaPredicted: 'المدة المتوقعة',
  agendaCatalogue: 'تقدير الدليل',
  agendaFactors: 'العوامل',
  agendaModelQuality: 'متوسط الخطأ {{mae}} دقيقة مقابل {{baseline}} دقيقة للدليل',
  agendaNoPrediction: 'عملية غير مشمولة بالنموذج',
  agendaAdvisory: 'تقدير إرشادي مبني على الحالات السابقة.',

  supRooms: 'القاعات',
  supRoomLibre: 'شاغرة',
  supRoomOccupee: 'مشغولة',
  supRoomNettoyage: 'تنظيف',
  supRoomMaintenance: 'صيانة',
  supQueue: 'قائمة المرضى',
  supWaiting: 'في الانتظار',
  supInProgress: 'قيد التنفيذ',
  supDone: 'منتهية',
  supTeam: 'الفريق',
  supNoCase: 'لا توجد عملية',
  supTotalToday: 'عمليات اليوم',

  dashToday: 'عمليات اليوم',
  dashRunning: 'قيد التنفيذ',
  dashDone: 'منتهية',
  dashCancelled: 'ملغاة',
  dashRooms: 'قاعات مشغولة',
  dashCycles: 'دورات جارية',
  dashSterile: 'صناديق معقّمة',
  dashExpired: 'صناديق منتهية الصلاحية',
  dashActivity: 'نشاط الجناح',
  dashActivityCases: 'عمليات في اليوم',
  dashModel: 'نموذج المدة',
  dashModelError: 'الفارق الوسيط عن المدة المتوقعة',
  dashModelBasis: 'مقاس على {{n}} عملية مقفلة',
  dashMedianDuration: 'المدة الوسيطة',
  dashOccupancy: 'القاعات المستعملة',
  dashMinutes: 'د',
  dashAlerts: 'إنذارات مفتوحة',

  recallTitle: 'الاستدعاء الصحي',
  recallIntro: 'قد يُكتشف عدم مطابقة دورة بعد استعمال الصناديق. تحدد هذه الصفحة المرضى المعنيين.',
  recallNoFailure: 'لا توجد دورة غير مطابقة.',
  recallExposed: 'المرضى المعنيون',
  recallTrays: 'الصناديق',
  recallPhysico: 'فيزيائي كيميائي',
  recallBio: 'بيولوجي',
  recallConform: 'مطابق',
  recallFailed: 'غير مطابق',
  recallShowPatients: 'عرض المرضى المعنيين',
  recallWindow: 'ينتهي التعرض عند إعادة تعقيم الصندوق.',

  reportTitle: 'تقرير العملية',
  reportOpen: 'التقرير',
  reportSign: 'المصادقة والتوقيع',
  reportSigned: 'تمت المصادقة على التقرير',
  reportExport: 'تصدير بصيغة PDF',
  reportNotClosed: 'يجب إقفال العملية قبل إنشاء التقرير.',
  reportPreview: 'معاينة',
  reportDeterministic: 'تقرير مُولّد من البيانات المسجّلة. لا إدخال حر.',

  settingsAccount: 'الحساب',
  settingsSaved: 'تم الحفظ',
  settingsServerInvalid: 'عنوان غير صالح',
  settingsLanguage: 'اللغة',
  settingsServerAddress: 'عنوان الخادم',
  settingsServerHint: 'مثال: http://192.168.1.50:8000',
};

export const translations = { fr, ar } as const;

export type Locale = keyof typeof translations;

export const localeLabels: Record<Locale, string> = {
  fr: 'Français',
  ar: 'العربية',
};
