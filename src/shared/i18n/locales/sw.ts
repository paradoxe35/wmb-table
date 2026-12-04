const sw: Record<string, string> = {
    // ── Sidebar menu ──
    Historique: 'Historia',
    Recherche: 'Tafuta',
    Sujets: 'Mada',
    Notes: 'Vidokezo',
    Soulignages: 'Maandishi yaliyoangaziwa',
    'Aucun soulignage': 'Hakuna maandishi yaliyoangaziwa',
    'Supprimer ce soulignage ?': 'Futa uangaziaji huu?',
    'Soulignage supprimé': 'Uangaziaji umefutwa',
    'Erreur lors du chargement des soulignages':
        'Hitilafu wakati wa kupakia maandishi yaliyoangaziwa',
    'Charger plus': 'Pakia zaidi',
    Paramètres: 'Mipangilio',

    // ── Viewer menu ──
    Outils: 'Zana',
    Lecture: 'Usomaji',

    // ── Sidebar documents ──
    Prédications: 'Mahubiri',
    Bible: 'Biblia',
    'Aucun document ajouté': 'Hakuna waraka ulioongezwa',
    'Choisir un document': 'Chagua waraka',
    'Choisir une date': 'Chagua tarehe',
    'Mes documents': 'Nyaraka zangu',
    Gérer: 'Dhibiti',
    Alphabet: 'Alfabeti',
    Année: 'Mwaka',
    Années: 'Miaka',
    'A-Z': 'A-Z',
    'Formats pris en charge : PDF, TXT, MD, DOCX, EPUB.':
        'Miundo inayotumika: PDF, TXT, MD, DOCX, EPUB.',
    'Importer un document': 'Ingiza waraka',
    'Document importé dans la note': 'Waraka umeingizwa kwenye dokezo',
    'Cette note contient déjà du contenu.': 'Dokezo hili tayari lina maudhui.',
    'Note introuvable.': 'Dokezo halijapatikana.',
    "Erreur lors de l'import du document.": 'Hitilafu wakati wa kuingiza waraka.',
    'Format de document non pris en charge.': 'Muundo wa waraka hautumiki.',
    'Le fichier est trop volumineux.': 'Faili ni kubwa mno.',

    // ── Settings index ──
    Général: 'Jumla',
    'Vue document': 'Mwonekano wa waraka',
    Langues: 'Lugha',
    'Lecture audio': 'Usomaji wa sauti',
    Sauvegarde: 'Hifadhi nakala',
    'Mise à jour': 'Sasisho',
    'Gérez les préférences de votre application.': 'Dhibiti mapendeleo ya programu yako.',
    Assistant: 'Msaidizi',
    'Assistant IA': 'Msaidizi wa AI',
    'Clé API': 'Ufunguo wa API',
    'URL de base': 'URL ya msingi',
    Modèle: 'Mfano',
    Identifiant: 'Kitambulisho',
    'Nom affiché': 'Jina linaloonekana',
    Optionnel: 'Hiari',
    'Modèle par défaut': 'Mfano chaguomsingi',
    'URL par défaut': 'URL chaguomsingi',
    Recommandé: 'Inapendekezwa',
    Installé: 'Imesakinishwa',
    Nouveau: 'Mpya',

    // ── AI settings ──
    'Choisissez le service à utiliser pour le chat IA.':
        'Chagua huduma ya kutumia kwa mazungumzo ya AI.',
    'Choisir un fournisseur': 'Chagua mtoa huduma',
    "Choisissez un fournisseur pour utiliser l'assistant.":
        'Chagua mtoa huduma ili kutumia msaidizi.',
    'Ajoutez une clé API pour utiliser ce fournisseur.':
        'Ongeza ufunguo wa API ili kutumia mtoa huduma huyu.',
    "Les paramètres de l'assistant n'ont pas pu être enregistrés.":
        'Mipangilio ya msaidizi haikuweza kuhifadhiwa.',
    Personnalisé: 'Maalum',
    'Comportement des langues': 'Tabia ya lugha',
    "L'assistant suit la langue active, sauf si vous demandez explicitement une autre langue.":
        'Msaidizi hufuata lugha ya maudhui, isipokuwa ukiombe wazi lugha nyingine.',
    'Suivre la langue active': 'Fuata lugha iliyo hai',
    'Changer uniquement sur demande': 'Badilisha tu unapoombwa',
    "Utilisez l'identifiant exact du modèle fourni par ce service.":
        'Tumia kitambulisho halisi cha mfano kilichotolewa na huduma hii.',

    // ── MCP server ──
    'Serveur MCP': 'Seva ya MCP',
    'Permet à votre propre application d’IA (Claude Desktop, Codex…) d’utiliser votre bibliothèque Wmb Table.':
        'Inaruhusu programu yako mwenyewe ya AI (Claude Desktop, Codex…) kutumia maktaba yako ya Wmb Table.',
    'Autoriser les modifications (notes et sujets)': 'Ruhusu mabadiliko (maelezo na mada)',
    'Votre application d’IA peut créer et modifier vos notes et vos sujets.':
        'Programu yako ya AI inaweza kuunda na kubadilisha maelezo na mada zako.',
    'Votre application d’IA peut seulement lire votre bibliothèque.':
        'Programu yako ya AI inaweza kusoma maktaba yako tu.',
    'Adresse du serveur': 'Anwani ya seva',
    'Le port habituel {{defaultPort}} était occupé : Wmb Table utilise le port {{port}}.':
        'Mlango wa kawaida {{defaultPort}} ulikuwa unatumika: Wmb Table inatumia mlango {{port}}.',
    'Ajoutez ces lignes au fichier ~/.codex/config.toml.':
        'Ongeza mistari hii kwenye faili ~/.codex/config.toml.',
    'Ajoutez ceci au fichier claude_desktop_config.json (Paramètres, Développeur, Modifier la configuration), puis redémarrez Claude Desktop. Node.js doit être installé.':
        'Ongeza hii kwenye faili claude_desktop_config.json (Settings, Developer, Edit Config), kisha anzisha upya Claude Desktop. Node.js lazima iwe imesakinishwa.',
    'Copier {{label}}': 'Nakili {{label}}',
    Copié: 'Imenakiliwa',
    'Le serveur MCP n’a pas pu démarrer : les ports {{firstPort}} à {{lastPort}} sont déjà utilisés. Fermez l’application qui les occupe, puis réactivez le serveur.':
        'Seva ya MCP haikuweza kuanza: milango {{firstPort}} hadi {{lastPort}} tayari inatumika. Funga programu inayoitumia, kisha washa seva tena.',
    'Le serveur MCP n’a pas pu démarrer. Réessayez ou redémarrez Wmb Table.':
        'Seva ya MCP haikuweza kuanza. Jaribu tena au anzisha upya Wmb Table.',
    'Le réglage du serveur MCP n’a pas pu être enregistré.':
        'Mpangilio wa seva ya MCP haukuweza kuhifadhiwa.',
    Commande: 'Amri',
    '{{method}} (recommandé)': '{{method}} (inapendekezwa)',
    'Autre méthode : {{method}}': 'Njia nyingine: {{method}}',
    'Wmb Table doit être ouvert.': 'Wmb Table lazima iwe wazi.',
    'Fonctionne même quand Wmb Table est fermé.': 'Inafanya kazi hata Wmb Table ikiwa imefungwa.',
    'Autre application': 'Programu nyingine',
    'Le fichier de configuration de Claude Desktop n’est pas un JSON valide : Wmb Table ne l’a pas modifié. Corrigez-le, ou ajoutez la configuration ci-dessous à la main.':
        'Faili la mipangilio la Claude Desktop si JSON sahihi: Wmb Table haikulibadilisha. Lirekebishe, au ongeza mipangilio iliyo hapa chini kwa mkono.',
    'Wmb Table n’a pas le droit de modifier le fichier de configuration de Claude Desktop. Ajoutez la configuration ci-dessous à la main.':
        'Wmb Table hairuhusiwi kubadilisha faili la mipangilio la Claude Desktop. Ongeza mipangilio iliyo hapa chini kwa mkono.',
    'Le fichier de configuration de Claude Desktop n’a pas pu être lu ou enregistré. Ajoutez la configuration ci-dessous à la main.':
        'Faili la mipangilio la Claude Desktop halikuweza kusomwa au kuhifadhiwa. Ongeza mipangilio iliyo hapa chini kwa mkono.',
    'Claude Desktop n’est pas installé sur cet ordinateur.':
        'Claude Desktop haijasakinishwa kwenye kompyuta hii.',
    'Télécharger Claude Desktop': 'Pakua Claude Desktop',
    'Après l’installation, revenez ici pour le configurer automatiquement, ou copiez la configuration ci-dessous.':
        'Baada ya kuisakinisha, rudi hapa kuisanidi kiotomatiki, au nakili mipangilio iliyo hapa chini.',
    'Déjà configuré': 'Tayari imesanidiwa',
    'Wmb Table a été ajouté à Claude Desktop. Redémarrez Claude Desktop pour l’utiliser.':
        'Wmb Table imeongezwa kwenye Claude Desktop. Anzisha upya Claude Desktop ili uitumie.',
    'Configurer automatiquement': 'Sanidi kiotomatiki',
    'La configuration enregistrée dans Claude Desktop ne correspond plus à cette copie de Wmb Table.':
        'Mipangilio iliyohifadhiwa kwenye Claude Desktop hailingani tena na nakala hii ya Wmb Table.',
    'Ajoute Wmb Table au fichier de configuration de Claude Desktop, après en avoir fait une copie de sauvegarde. Les autres serveurs restent inchangés.':
        'Huongeza Wmb Table kwenye faili la mipangilio la Claude Desktop, baada ya kutengeneza nakala ya akiba. Seva nyingine hazibadiliki.',
    'Ajoutez un serveur MCP « Streamable HTTP » avec cette adresse.':
        'Ongeza seva ya MCP ya «Streamable HTTP» yenye anwani hii.',
    'Ou laissez votre application lancer Wmb Table avec cette commande (stdio).':
        'Au acha programu yako ianzishe Wmb Table kwa amri hii (stdio).',
    'Serveur HTTP sans fenêtre': 'Seva ya HTTP bila dirisha',
    Avancé: 'Ya kina',
    'Ajoutez ceci au fichier claude_desktop_config.json (Paramètres, Développeur, Modifier la configuration), puis redémarrez Claude Desktop.':
        'Ongeza hii kwenye faili claude_desktop_config.json (Mipangilio, Msanidi, Hariri usanidi), kisha uanzishe upya Claude Desktop.',
    Configuration: 'Usanidi',
    'Commande de développement : cette copie de Wmb Table n’est pas installée.':
        'Amri ya maendeleo: nakala hii ya Wmb Table haijasakinishwa.',
    'Lancez cette commande dans un terminal et laissez-le ouvert ; Ctrl+C arrête le serveur. Fermez d’abord Wmb Table s’il est ouvert : il utilise déjà ce port.':
        'Endesha amri hii kwenye terminal na uiache wazi; Ctrl+C inasimamisha seva. Funga Wmb Table kwanza ikiwa iko wazi: tayari inatumia mlango huu.',
    'Le serveur MCP est désactivé. Activez « Serveur MCP » dans Wmb Table → Paramètres → Assistant.':
        'Seva ya MCP imezimwa. Washa «Seva ya MCP» katika Wmb Table → Mipangilio → Msaidizi.',
    'La langue « {{language}} » n’est pas installée dans Wmb Table. Installées : {{installed}}.':
        'Lugha «{{language}}» haijasakinishwa katika Wmb Table. Zilizosakinishwa: {{installed}}.',
    'Serveur MCP de Wmb Table : {{url}}': 'Seva ya MCP ya Wmb Table: {{url}}',
    'Le port {{port}} est déjà utilisé (Wmb Table sert peut-être déjà cette adresse).':
        'Mlango {{port}} tayari unatumika (huenda Wmb Table tayari inahudumia anwani hii).',
    'Les ports {{firstPort}} à {{lastPort}} sont déjà utilisés.':
        'Milango {{firstPort}} hadi {{lastPort}} tayari inatumika.',

    // ── AI provider descriptions ──
    'Fonctionne sans connexion internet, directement sur votre ordinateur.':
        'Hufanya kazi bila intaneti, moja kwa moja kwenye kompyuta yako.',
    'Accédez à plusieurs modèles avec une seule clé API.':
        'Pata mifano mingi kwa ufunguo mmoja wa API.',
    'ChatGPT et autres modèles OpenAI.': 'ChatGPT na mifano mingine ya OpenAI.',
    'Les modèles Gemini de Google.': 'Mifano ya Gemini ya Google.',
    "Les modèles Claude d'Anthropic.": 'Mifano ya Claude ya Anthropic.',
    'Utilisez Ollama via son API compatible OpenAI, en local ou avec une URL cloud.':
        'Tumia Ollama kupitia API yake inayolingana na OpenAI, ndani ya kompyuta au kwa URL ya cloud.',

    // ── AI custom providers ──
    'Ajouter un fournisseur': 'Ongeza mtoa huduma',
    'Compatible avec l’API OpenAI.': 'Inalingana na API ya OpenAI.',
    'Supprimer ce fournisseur ?': 'Futa mtoa huduma huyu?',
    'Un fournisseur avec ce nom existe déjà.': 'Mtoa huduma mwenye jina hili tayari yupo.',
    "L'URL de base est requise.": 'URL ya msingi inahitajika.',
    "L'URL doit commencer par http:// ou https://.": 'URL lazima ianze na http:// au https://.',
    "Cette URL n'est pas valide.": 'URL hii si sahihi.',
    'Supprimer le fournisseur {{name}}': 'Futa mtoa huduma {{name}}',
    'ex: Mon Service IA': 'mf.: Huduma Yangu ya AI',
    'ex: gpt-4o-mini': 'mf.: gpt-4o-mini',
    'Taille du contexte (tokens)': 'Ukubwa wa muktadha (tokeni)',

    // ── AI provider test ──
    'Tester la connexion': 'Pima muunganisho',
    Connecté: 'Imeunganishwa',
    Échec: 'Imeshindwa',
    'La connexion a échoué.': 'Muunganisho umeshindwa.',
    'La clé API a été refusée. Vérifiez-la puis réessayez.':
        'Ufunguo wa API umekataliwa. Uhakiki kisha ujaribu tena.',
    "Le modèle ou l'adresse est introuvable. Vérifiez le modèle et l'URL de base.":
        'Modeli au anwani haikupatikana. Hakiki modeli na URL ya msingi.',
    "Impossible de joindre le serveur. Vérifiez l'URL de base et votre connexion.":
        'Imeshindwa kufikia seva. Hakiki URL ya msingi na muunganisho wako.',
    'La clé API est manquante pour ce fournisseur.': 'Ufunguo wa API haupo kwa mtoa huduma huyu.',
    'Fournisseur IA inconnu.': 'Mtoa huduma wa AI hajulikani.',
    'Validation du fournisseur impossible.': 'Haiwezekani kuthibitisha mtoa huduma.',
    'La synthèse du navigateur est gérée dans le processus renderer.':
        'Usanisi wa sauti wa kivinjari unasimamiwa katika mchakato wa renderer.',
    'La prévisualisation du navigateur est gérée dans le processus renderer.':
        'Muhtasari wa kivinjari unasimamiwa katika mchakato wa renderer.',
    'Fournisseur TTS inconnu.': 'Mtoa huduma wa TTS hajulikani.',
    'Fournisseur TTS introuvable.': 'Mtoa huduma wa TTS hakupatikana.',
    'Ce fournisseur ne prend pas en charge le téléchargement de modèles.':
        'Mtoa huduma huyu hauungi mkono upakuaji wa mifano.',
    'Ce fournisseur ne prend pas en charge la suppression de modèles.':
        'Mtoa huduma huyu hauungi mkono ufutaji wa mifano.',
    'Ce fournisseur ne prend pas en charge le clonage de voix.':
        'Mtoa huduma huyu hauungi mkono uundaji wa nakala ya sauti.',
    'Voix de référence introuvable.': 'Sauti ya rejea haikupatikana.',
    "La clé API OpenAI n'est pas configurée.": 'Ufunguo wa API wa OpenAI haujasanidiwa.',
    "La clé API ElevenLabs n'est pas configurée.": 'Ufunguo wa API wa ElevenLabs haujasanidiwa.',
    "La clé API Cartesia n'est pas configurée.": 'Ufunguo wa API wa Cartesia haujasanidiwa.',
    "Aucune voix Cartesia n'est sélectionnée.": 'Hakuna sauti ya Cartesia iliyochaguliwa.',
    'La langue est requise pour cloner une voix Cartesia.':
        'Lugha inahitajika ili kunakili sauti ya Cartesia.',
    'Le nom du modèle est requis pour le téléchargement Sherpa.':
        'Jina la mfano linahitajika kwa upakuaji wa Sherpa.',
    'Modèle Sherpa inconnu.': 'Mfano wa Sherpa haujulikani.',
    'Cette voix ne peut pas être lue sur cet ordinateur.':
        'Sauti hii haiwezi kuchezwa kwenye kompyuta hii.',

    // ── AI errors ──
    'Aucun fournisseur IA configuré. Sélectionnez un fournisseur dans les paramètres.':
        'Hakuna mtoa huduma wa AI aliyesanidiwa. Chagua mtoa huduma kwenye mipangilio.',
    'Aucun modèle configuré pour ce fournisseur. Définissez un modèle dans les paramètres.':
        'Hakuna mfano uliosanidiwa kwa mtoa huduma huyu. Weka mfano kwenye mipangilio.',

    // ── AI chat ──
    "Posez une question sur un sujet d'étude : l'assistant développe le thème, rapproche ce que disent les prédications et les Écritures, et vous donne les références pour vérifier par vous-même.":
        'Uliza swali kuhusu mada ya kujifunza: msaidizi huikuza mada, huunganisha yale yanayosemwa na mahubiri na Maandiko, na hukupa marejeo ili ujithibitishie mwenyewe.',
    "Pour l'utiliser, choisissez un service d'IA — par exemple OpenAI, Claude, Gemini, OpenRouter, ou Ollama sur votre ordinateur — et ajoutez votre clé API si le service en demande une.":
        'Ili kumtumia, chagua huduma ya AI — kwa mfano OpenAI, Claude, Gemini, OpenRouter, au Ollama kwenye kompyuta yako — kisha ongeza ufunguo wako wa API ikiwa huduma inauhitaji.',
    "Configurer l'assistant": 'Sanidi msaidizi',
    'Voir le guide': 'Soma mwongozo',
    'Le saviez-vous ? <u>{{feature}}</u> peut vous aider à explorer un sujet et comprendre plus vite ce que vous cherchez.':
        'Je, unajua? <u>{{feature}}</u> inaweza kukusaidia kuchunguza mada na kuelewa haraka zaidi unachotafuta.',
    'Configurez <u>{{feature}}</u> pour poser vos questions, approfondir un thème, comparer plusieurs prédications, retrouver des passages bibliques et obtenir des réponses claires sans tout parcourir manuellement.':
        'Sanidi <u>{{feature}}</u> ili kuuliza maswali, kuchunguza mada kwa kina, kulinganisha mahubiri mengi, kupata vifungu vya Biblia na kupata majibu wazi bila kupitia kila kitu kwa mkono.',
    "Ouvrir les réglages de l'assistant": 'Fungua mipangilio ya msaidizi',
    'Le saviez-vous ? <u>{{feature}}</u> peut lire vos documents.':
        'Je, unajua? <u>{{feature}}</u> inaweza kusoma nyaraka zako kwa sauti.',
    'Choisissez une voix pour <u>{{feature}}</u>, puis lancez la lecture directement depuis vos documents.':
        'Chagua sauti kwa <u>{{feature}}</u>, kisha anza usomaji moja kwa moja kutoka kwenye nyaraka zako.',
    'Ouvrir les réglages audio': 'Fungua mipangilio ya sauti',
    'Le saviez-vous ? <u>{{feature}}</u> peut protéger vos données.':
        'Je, unajua? <u>{{feature}}</u> inaweza kulinda data zako.',
    'Connectez Google Drive pour que <u>{{feature}}</u> garde vos notes, sujets et réglages synchronisés.':
        'Unganisha Google Drive ili <u>{{feature}}</u> iweke vidokezo, mada na mipangilio yako katika usawazishaji.',
    'Ouvrir les réglages de sauvegarde': 'Fungua mipangilio ya hifadhi nakala',
    'Posez votre question...': 'Uliza swali lako...',
    'Posez votre question... ({{shortcut}} pour une nouvelle ligne)':
        'Uliza swali lako... ({{shortcut}} kwa mstari mpya)',
    'Essayez une question pour commencer': 'Jaribu swali ili kuanza',
    'Suggère-moi un thème à étudier.': 'Nipendekezee mada ya kujifunza.',
    'Aide-moi à formuler une question de recherche.': 'Nisaidie kuunda swali la utafiti.',
    'Trouve-moi quelques références utiles sur un sujet.':
        'Nipatie marejeo machache yenye manufaa kuhusu mada fulani.',
    'Compare plusieurs références sur un même sujet.':
        'Linganisha marejeo kadhaa kuhusu mada moja.',
    Envoyer: 'Tuma',
    Arrêter: 'Simamisha',
    '{{count}} message en attente': 'ujumbe {{count}} unasubiri',
    '{{count}} messages en attente': 'ujumbe {{count}} unasubiri',
    'Ils seront envoyés dès que cette réponse se termine.':
        'Zitatumwa mara tu jibu hili litakapomalizika.',
    "En attente d'envoi.": 'Zinasubiri kutumwa.',
    "Ajoutez un message à la file d'attente...": 'Ongeza ujumbe kwenye foleni...',
    "Ajoutez un message à la file d'attente... ({{shortcut}} pour une nouvelle ligne)":
        'Ongeza ujumbe kwenye foleni... ({{shortcut}} kwa mstari mpya)',
    "Ajouter à la file d'attente": 'Ongeza kwenye foleni',
    'Retirer de la file': 'Ondoa kwenye foleni',
    'Maj+Entrée': 'Shift+Enter',
    Conversations: 'Mazungumzo',
    'Nouvelle conversation': 'Mazungumzo mapya',
    'Conversation renommée': 'Mazungumzo yamebadilishwa jina',
    'Aucune conversation': 'Hakuna mazungumzo',
    'Aucun sujet': 'Hakuna mada',
    'Sélectionner ou saisir un modèle': 'Chagua au andika mfano',
    "Ce modèle est trop limité pour l'assistant. Choisissez-en un autre dans les paramètres.":
        'Mfano huu ni finyu mno kwa msaidizi. Chagua mwingine katika mipangilio.',
    "Ce modèle est trop limité pour l'assistant. Choisissez-en un autre pour pouvoir l'utiliser.":
        'Mfano huu ni finyu mno kwa msaidizi. Chagua mwingine ili uweze kuutumia.',
    'Voir le raisonnement': 'Onyesha hoja',
    'Masquer le raisonnement': 'Ficha hoja',
    'Actions de la conversation': 'Vitendo vya mazungumzo',
    '{{count}} dernières lignes': 'mistari {{count}} ya mwisho',
    '+{{count}} autre': '+{{count}} nyingine',
    '+{{count}} autres': '+{{count}} nyingine',
    Conversation: 'Mazungumzo',
    'Nom de la conversation': 'Jina la mazungumzo',
    maintenant: 'sasa',
    '{{count}}min': '{{count}}dk',
    '{{count}}h': '{{count}}saa',
    '{{count}}j': '{{count}}d',
    '{{count}}sem': '{{count}}wiki',
    '{{count}}mois': '{{count}}mwezi',
    '{{count}}a': '{{count}}mwaka',
    'Cette conversation est vide.': 'Mazungumzo haya ni tupu.',
    Vous: 'Wewe',
    'Créé le': 'Imeundwa tarehe',
    'Mis à jour le': 'Imesasishwa tarehe',
    'Exporté le': 'Imehamishwa tarehe',
    'Réponse sans texte': 'Jibu lisilo na maandishi',
    'Réponse coupée : elle a atteint la longueur maximale que ce modèle peut écrire.':
        'Jibu limekatika: limefikia urefu wa juu kabisa ambao modeli hii inaweza kuandika.',
    "Le modèle n'a pas répondu à temps. Réessayez, ou choisissez un modèle plus rapide dans les paramètres.":
        'Modeli haikujibu kwa wakati. Jaribu tena, au chagua modeli yenye kasi zaidi kwenye mipangilio.',
    'Aller en bas': 'Nenda chini',
    'Une génération est en cours.': 'Uundaji unaendelea.',
    Réessayer: 'Jaribu tena',
    'Conversation introuvable.': 'Mazungumzo hayajapatikana.',
    'Supprimer cette conversation ?': 'Futa mazungumzo haya?',
    'Supprimer toutes les conversations ?': 'Futa mazungumzo yote?',
    "Vider l'historique": 'Futa historia',
    "Recherche incomplète : la limite d'étapes a été atteinte.":
        'Utafiti haujakamilika: kikomo cha hatua kimefikiwa.',
    'Arrêté par vous.': 'Imesimamishwa na wewe.',
    "Le modèle n'a renvoyé aucun texte.": 'Modeli haikurudisha maandishi yoyote.',
    "L'assistant n'est pas encore configuré.": 'Msaidizi bado haujawekwa.',
    'Clé API refusée. Vérifiez-la dans les paramètres.':
        'Ufunguo wa API umekataliwa. Uangalie katika mipangilio.',
    'Modèle introuvable chez ce fournisseur. Choisissez-en un autre.':
        'Modeli haikupatikana kwa mtoa huduma huyu. Chagua nyingine.',
    'Trop de demandes pour le moment. Patientez un peu, puis réessayez.':
        'Maombi ni mengi kwa sasa. Subiri kidogo, kisha ujaribu tena.',
    'Quota ou crédit épuisé chez le fournisseur.': 'Kiwango au salio limekwisha kwa mtoa huduma.',
    'La conversation est trop longue pour ce modèle. Commencez une nouvelle conversation.':
        'Mazungumzo ni marefu mno kwa modeli hii. Anzisha mazungumzo mapya.',
    'Le serveur du service IA est indisponible pour le moment.':
        'Seva ya huduma ya AI haipatikani kwa sasa.',
    'Connexion perdue avec le service IA. Vérifiez votre réseau.':
        'Muunganisho na huduma ya AI umepotea. Angalia mtandao wako.',
    "Le service IA n'a pas répondu à temps.": 'Huduma ya AI haikujibu kwa wakati.',
    'Le service IA a refusé la demande.': 'Huduma ya AI imekataa ombi.',
    'Une erreur est survenue.': 'Hitilafu imetokea.',
    'Poursuivre la recherche': 'Endelea na utafiti',
    'Ouvrir les paramètres IA': 'Fungua mipangilio ya AI',
    "Continue ta réponse là où elle s'est arrêtée.": 'Endelea na jibu lako pale liliposimama.',
    'Poursuis tes recherches, puis complète ta réponse.':
        'Endelea na utafiti wako, kisha ukamilishe jibu lako.',
    'Réponse en cours': 'Jibu linaandikwa',
    Renvoyer: 'Tuma tena',
    'La suppression de la conversation a échoué.': 'Imeshindikana kufuta mazungumzo.',
    "La suppression de l'historique a échoué.": 'Imeshindikana kufuta historia.',
    'La relance de la réponse a échoué.': 'Imeshindikana kujaribu tena jibu.',
    'La relance est disponible uniquement pour le dernier message utilisateur.':
        'Kujaribu tena kunapatikana tu kwa ujumbe wa mwisho wa mtumiaji.',

    // ── AI tool results ──
    'Recherche de sermons': 'Utafutaji wa mahubiri',
    'Lecture du sermon': 'Usomaji wa hubiri',
    'Recherche dans le contenu': 'Utafutaji ndani ya maudhui',
    'Versions de la Bible': 'Matoleo ya Biblia',
    'Passage biblique': 'Kifungu cha Biblia',
    'Liste des sujets': 'Orodha ya mada',
    'Création de sujet': 'Uundaji wa mada',
    'Ajout au sujet': 'Imeongezwa kwenye mada',
    'Liste des notes': 'Orodha ya vidokezo',
    'Lecture de la note': 'Usomaji wa kidokezo',
    'Création de note': 'Uundaji wa kidokezo',
    'Mise à jour de la note': 'Usasishaji wa kidokezo',
    'Ajout à la note': 'Imeongezwa kwenye kidokezo',
    'Rechercher dans la note': 'Tafuta katika kidokezo',
    'Rechercher dans la note…': 'Tafuta katika kidokezo…',
    'Remplacer par…': 'Badilisha na…',
    'Tout remplacer': 'Badilisha yote',
    'Respecter la casse': 'Zingatia herufi kubwa',
    'Résultat précédent': 'Matokeo yaliyotangulia',
    'Résultat suivant': 'Matokeo yanayofuata',
    'Aucun résultat': 'Hakuna matokeo',
    'Lecture du sujet': 'Kusoma mada',
    'Retrait du sujet': 'Imeondolewa kwenye mada',
    'Modification de la note': 'Kuhariri kidokezo',
    'Recherche dans les documents': 'Utafutaji katika nyaraka',
    'Recherche biblique': 'Utafutaji wa Biblia',
    'Recherche approfondie': 'Utafiti wa kina',
    'Recherche incomplète': 'Utafiti haujakamilika',
    'Langues disponibles': 'Lugha zinazopatikana',
    'Documents personnalisés': 'Nyaraka maalum',
    'Lecture du document': 'Usomaji wa waraka',

    // ── AI books ──
    'Liste des livres': 'Orodha ya vitabu',
    'Chapitres du livre': 'Sura za kitabu',
    'Recherche dans les livres': 'Utafutaji katika vitabu',
    'Lecture du livre': 'Usomaji wa kitabu',
    'Téléchargez le texte de ce livre depuis l’onglet Livres pour le lire.':
        'Pakua maandishi ya kitabu hiki kutoka kichupo cha Vitabu ili ukisome.',

    // ── General tab ──
    'Langue active': 'lugha ya maudhui',
    'Langue de la bibliothèque': 'Lugha ya maktaba',
    Bibliothèque: 'Maktaba',
    'Langues installées': 'Lugha zilizosakinishwa',
    "Documentation d'utilisation": 'Nyaraka za mtumiaji',
    "Impossible d'ouvrir la documentation": 'Haiwezekani kufungua nyaraka',
    Actif: 'Inatumika',
    'En pause': 'Imesitishwa',
    'Non connecté': 'Haijaunganishwa',
    'À jour': 'Imesasishwa',
    Ouvrir: 'Fungua',

    // ── Library tab ──
    'Changer la langue': 'Badilisha lugha',
    'Gérer la bibliothèque': 'Dhibiti maktaba',
    'Aucune langue installée': 'Hakuna lugha iliyosakinishwa',
    'Bibliothèque vide': 'Maktaba tupu',

    // ── TTS tab ──
    'Fournisseur actif': 'Mtoa huduma anayefanya kazi',
    'Le service qui lira le texte à voix haute.': 'Huduma itakayosoma maandishi kwa sauti.',
    'Changer la voix automatiquement': 'Badilisha sauti kiotomatiki',
    'Choisir automatiquement une voix adaptée à la langue du document.':
        'Chagua kiotomatiki sauti inayolingana na lugha ya waraka.',
    'Mode de surlignage': 'Hali ya uangaziaji',
    'Choisissez comment le texte est mis en évidence pendant la lecture.':
        'Chagua jinsi maandishi yataangaziwa wakati wa usomaji.',
    Phrase: 'Sentensi',
    Paragraphe: 'Aya',
    'Vitesse de lecture: {{rate}}x': 'Kasi ya usomaji: {{rate}}x',
    'Pause entre les segments: {{gap}}s': 'Pumziko kati ya sehemu: {{gap}}s',
    'Durée de la pause entre chaque phrase ou paragraphe lu.':
        'Muda wa pumziko kati ya kila sentensi au aya inayosomwa.',
    'Cache audio': 'Akiba ya sauti',
    'Les lectures passées sont conservées pour une relecture plus rapide.':
        'Usomaji wa awali huwekwa akibani kwa urejeshaji wa haraka zaidi.',
    Utilisé: 'Imetumika',
    Limite: 'Kikomo',
    Vider: 'Futa',
    'Cache audio vidé': 'Akiba ya sauti imefutwa',
    'Vider le cache audio ?': 'Futa akiba ya sauti?',
    'Toutes les lectures en mémoire seront supprimées.': 'Usomaji wote uliowekwa akibani utafutwa.',
    'Taille maximale du cache': 'Ukubwa wa juu wa akiba',

    // ── TTS enhanced reading ──
    'Lecture améliorée': 'Usomaji ulioboreshwa',
    "Lire l'introduction": 'Soma utangulizi',
    'Annonce le titre, la date et le lieu avant de commencer la lecture.':
        'Hutangaza kichwa, tarehe na mahali kabla ya kuanza kusoma.',
    'Annoncer les numéros': 'Tangaza namba',
    'Annonce le numéro du verset ou du paragraphe avant de le lire.':
        'Hutangaza namba ya mstari au aya kabla ya kuisoma.',
    'Lire tout le livre (Bible)': 'Soma kitabu chote (Biblia)',
    'Continue automatiquement au chapitre suivant après avoir terminé.':
        'Huendelea kiotomatiki kwenye sura inayofuata baada ya kumaliza.',
    'Défiler automatiquement': 'Telezesha kiotomatiki',
    'Fait défiler la page pour toujours voir le texte en cours de lecture.':
        'Huteleza ukurasa ili maandishi yanayosomwa yaendelee kuonekana.',

    // ── TTS shared ──
    'Voix du système': 'Sauti za mfumo',
    'Sherpa-ONNX TTS': 'Sherpa-ONNX TTS',
    'Kokoro TTS': 'Kokoro TTS',
    'ElevenLabs TTS': 'ElevenLabs TTS',
    'OpenAI TTS': 'OpenAI TTS',
    'Edge TTS (Microsoft)': 'Edge TTS (Microsoft)',
    'Gratuit, fonctionne sans connexion internet. Utilise les voix déjà installées sur votre ordinateur.':
        'Bure, hufanya kazi bila intaneti. Hutumia sauti ambazo tayari zimesakinishwa kwenye kompyuta yako.',
    'Gratuit, fonctionne sans connexion internet. Supporte de nombreuses langues et voix. Nécessite un premier téléchargement.':
        'Bure, hufanya kazi bila intaneti. Inasaidia lugha na sauti nyingi. Inahitaji upakuaji wa kwanza.',
    'Gratuit, fonctionne sans connexion internet. Bonne qualité, nécessite un premier téléchargement.':
        'Bure, hufanya kazi bila intaneti. Ubora mzuri, inahitaji upakuaji wa kwanza.',
    'Excellente qualité. Permet de cloner votre voix. Nécessite un compte et une connexion internet.':
        'Ubora bora sana. Huruhusu kunakili sauti yako. Inahitaji akaunti na intaneti.',
    'Excellente qualité, nombreuses langues disponibles. Nécessite un compte et une connexion internet.':
        'Ubora bora sana, lugha nyingi zinapatikana. Inahitaji akaunti na intaneti.',
    'Gratuit, bonne qualité, nombreuses langues. Nécessite une connexion internet. Aucun compte requis.':
        'Bure, ubora mzuri, lugha nyingi. Inahitaji intaneti. Hakuna akaunti inayohitajika.',
    Gratuit: 'Bure',
    Local: 'Ndani',
    Internet: 'Mtandao',
    o: 'B',
    Ko: 'KB',
    Mo: 'MB',
    Go: 'GB',

    // ── TTS provider browser ──
    Voix: 'Sauti',
    Volume: 'Sauti',
    Version: 'Toleo',
    'Tester la voix': 'Pima sauti',
    'Les voix disponibles dépendent de celles installées sur votre ordinateur.':
        'Sauti zinazopatikana hutegemea zile zilizosakinishwa kwenye kompyuta yako.',
    'Voix par défaut du système': 'Sauti chaguomsingi ya mfumo',
    'Automatique : {{voice}}': 'Kiotomatiki: {{voice}}',
    'Voix principales': 'Sauti kuu',
    Variantes: 'Aina nyingine za sauti',
    'Hauteur: {{value}}': 'Toni: {{value}}',
    'Ajuste la tonalité de la voix.': 'Hurekebisha toni ya sauti.',
    'Volume: {{value}}%': 'Kiasi cha sauti: {{value}}%',

    // ── TTS provider Kokoro ──
    'À télécharger une seule fois. Environ 160 Mo.': 'Pakua mara moja tu. Takribani MB 160.',
    'Télécharger le modèle': 'Pakua mfano',
    'Toutes les voix sont disponibles. La voix par défaut correspond à la langue active.':
        'Sauti zote zinapatikana. Sauti chaguomsingi inalingana na lugha ya maudhui.',
    'Modèle Kokoro téléchargé': 'Mfano wa Kokoro umepakuliwa',
    'Erreur: {{error}}': 'Hitilafu: {{error}}',
    'Erreur lors de la prévisualisation de la voix': 'Hitilafu wakati wa kusikiliza sauti kabla',
    "Impossible d'enregistrer les paramètres de Lecture audio.":
        'Haiwezekani kuhifadhi mipangilio ya usomaji wa sauti.',

    // ── TTS provider Sherpa ──
    'Voix disponible — {{lang}}': 'Sauti inapatikana — {{lang}}',
    'Téléchargez une voix pour la langue active du document.':
        'Pakua sauti kwa lugha inayotumika ya waraka.',
    'Télécharger « {{name}} »': 'Pakua "{{name}}"',
    'Voix active': 'Sauti inayotumika',
    'Voix installées ({{count}})': 'Sauti zilizosakinishwa ({{count}})',
    'Ajouter une autre langue': 'Ongeza lugha nyingine',
    'Recherchez une langue ou un nom de voix.': 'Tafuta lugha au jina la sauti.',
    'Ex: arabe, portugais, swahili…': 'Mf.: Kiarabu, Kireno, Kiswahili…',
    'Voix installée': 'Sauti imesakinishwa',
    'Voix {{number}}': 'Sauti {{number}}',
    '{{count}} voix dans ce pack': 'Sauti {{count}} katika kifurushi hiki',
    'Choisir une voix': 'Chagua sauti',
    'Voix supprimée': 'Sauti imeondolewa',
    Télécharger: 'Pakua',
    Téléchargement: 'Inapakua',
    Extraction: 'Inatoa',
    Finalisation: 'Inakamilisha',
    'Aucune voix disponible pour la langue active. Utilisez la recherche ci-dessus pour trouver une voix dans une autre langue.':
        'Hakuna sauti inayopatikana kwa lugha inayotumika. Tumia utafutaji hapo juu kupata sauti katika lugha nyingine.',
    // quality tags
    'Haute qualité': 'Ubora wa juu',
    'Qualité moyenne': 'Ubora wa kati',
    'Qualité légère': 'Ubora mwepesi',
    'Qualité minimale': 'Ubora wa chini kabisa',
    Multilingue: 'Lugha nyingi',

    // ── TTS provider ElevenLabs ──
    'Clé API ElevenLabs': 'Ufunguo wa API wa ElevenLabs',
    'Votre clé secrète ElevenLabs. Elle est stockée en toute sécurité sur votre ordinateur.':
        'Ufunguo wako wa siri wa ElevenLabs. Umehifadhiwa kwa usalama kwenye kompyuta yako.',
    'Les voix marquées « cloné » sont vos voix personnalisées.':
        'Sauti zilizoandikwa "zilizonakiliwa" ni sauti zako maalum.',
    'Le choix par défaut convient pour la plupart des usages.':
        'Chaguo chaguomsingi linafaa kwa matumizi mengi.',
    'Paramètres avancés': 'Mipangilio ya juu',
    'Voix clonées': 'Sauti zilizonakiliwa',
    'Vos voix personnalisées.': 'Sauti zako maalum.',
    'Cloner une voix': 'Nakili sauti',
    'Enregistrez un audio WAV ou MP3 de 10 à 60 secondes pour créer votre propre voix.':
        'Rekodi sauti ya WAV au MP3 ya sekunde 10 hadi 60 ili kuunda sauti yako mwenyewe.',
    'Nom de la voix (ex: MaVoix)': 'Jina la sauti (mf.: SautiYangu)',
    'Choisir un fichier audio': 'Chagua faili ya sauti',
    Cloner: 'Nakili',
    'Voix clonée avec succès': 'Sauti imenakiliwa kwa mafanikio',
    'Voix clonée supprimée': 'Sauti iliyonakiliwa imefutwa',
    'Voix de référence': 'Sauti za rejea',
    'Voix intégrées pour le clonage vocal. Clonez-les pour les utiliser.':
        'Sauti zilizojengewa ndani kwa kunakili sauti. Zinakili ili uzitumie.',
    Cloné: 'Imenakiliwa',
    'Erreur lors de la lecture': 'Hitilafu ya uchezaji',

    // ── TTS provider Edge ──
    'Sélectionnez une voix parmi les centaines disponibles, classées par langue.':
        'Chagua sauti moja kati ya mamia yanayopatikana, yaliyopangwa kwa lugha.',

    // ── TTS provider OpenAI ──
    'Clé API OpenAI': 'Ufunguo wa API wa OpenAI',
    'Votre clé secrète OpenAI. Elle est stockée en toute sécurité sur votre ordinateur.':
        'Ufunguo wako wa siri wa OpenAI. Umehifadhiwa kwa usalama kwenye kompyuta yako.',
    'Le choix par défaut offre la meilleure qualité.':
        'Chaguo chaguomsingi hutoa ubora bora zaidi.',
    'Marin et Cedar sont recommandées pour la meilleure qualité.':
        'Marin na Cedar yanapendekezwa kwa ubora bora zaidi.',

    // ── TTS provider Cartesia ──
    'Cartesia TTS': 'Cartesia TTS',
    'Clé API Cartesia': 'Ufunguo wa API wa Cartesia',
    'Votre clé secrète Cartesia. Elle est stockée en toute sécurité sur votre ordinateur.':
        'Ufunguo wako wa siri wa Cartesia. Umehifadhiwa kwa usalama kwenye kompyuta yako.',
    'Langue de la voix': 'Lugha ya sauti',
    "Sélectionnez la langue dans laquelle la voix clonée s'exprimera.":
        'Chagua lugha ambayo sauti iliyonakiliwa itatumia kuzungumza.',
    'Sélectionnez une voix': 'Chagua sauti',
    'Obtenir une clé API': 'Pata ufunguo wa API',

    // ── TTS controls ──
    'Pause lecture': 'Sitisha usomaji',
    'Reprendre la lecture': 'Endelea na usomaji',
    'Démarrer la lecture': 'Anza usomaji',
    'Lire à voix haute': 'Soma kwa sauti',
    'Revenir au début': 'Rudi mwanzo',
    'Pause voix': 'Sitisha sauti',
    'Reprendre la voix': 'Endelea na sauti',
    'Lecture audio indisponible': 'Usomaji wa sauti haupatikani',
    'Zoom arrière': 'Punguza ukubwa',
    'Zoom avant': 'Ongeza ukubwa',
    "Lire à partir d'ici": 'Soma kuanzia hapa',
    'Aucune voix disponible pour cette langue.': 'Hakuna sauti inayopatikana kwa lugha hii.',

    // ── TTS compatibility messages ──
    "Ce fournisseur n'est pas configuré. Ajoutez une clé API dans les paramètres de Lecture audio.":
        'Mtoa huduma huyu hajasetiwa. Ongeza ufunguo wa API kwenye mipangilio ya usomaji wa sauti.',
    "Le modèle vocal n'est pas téléchargé. Téléchargez-le dans les paramètres de Lecture audio.":
        'Mfano wa sauti haujapakuliwa. Pakua kwenye mipangilio ya usomaji wa sauti.',
    'Le modèle sélectionné ne prend pas en charge cette langue. Changez de modèle dans les paramètres de Lecture audio.':
        'Mfano uliochaguliwa hauungi mkono lugha hii. Badilisha mfano kwenye mipangilio ya usomaji wa sauti.',
    'Ce fournisseur ne prend pas en charge cette langue.':
        'Mtoa huduma huyu hauungi mkono lugha hii.',
    'Ce fournisseur ne peut pas lire cette langue.': 'Mtoa huduma huyu hawezi kusoma lugha hii.',
    'Le navigateur ne dispose pas de voix pour cette langue.':
        'Kivinjari hakina sauti kwa lugha hii.',
    'La langue du document ne correspond pas à la langue active. Changez la langue dans les paramètres.':
        'Lugha ya waraka hailingani na lugha inayotumika. Badilisha lugha kwenye mipangilio.',
    'La langue du document ne correspond pas à la langue active ({{language}}). Changez la langue dans les paramètres.':
        'Lugha ya waraka hailingani na lugha inayotumika ({{language}}). Badilisha lugha kwenye mipangilio.',
    'Impossible de vérifier la compatibilité du fournisseur.':
        'Haiwezekani kuthibitisha uoanifu wa mtoa huduma.',
    "Le serveur de voix est injoignable. Vérifiez son adresse et qu'il est démarré.":
        'Seva ya sauti haipatikani. Angalia anwani yake na kwamba inafanya kazi.',
    "Le serveur de voix n'a pas répondu à temps. Réessayez dans un instant.":
        'Seva ya sauti haikujibu kwa wakati. Jaribu tena baada ya muda mfupi.',
    'Le serveur de voix a refusé la clé API. Vérifiez-la dans les paramètres de Lecture audio.':
        'Seva ya sauti imekataa ufunguo wa API. Uangalie katika mipangilio ya Kusoma kwa sauti.',
    'Le serveur de voix ne trouve pas ce modèle ou cette voix. Vérifiez-les dans les paramètres de Lecture audio.':
        'Seva ya sauti haipati modeli au sauti hii. Viangalie katika mipangilio ya Kusoma kwa sauti.',
    'Le serveur de voix a répondu : {{detail}}': 'Seva ya sauti imejibu: {{detail}}',
    'Connexion au serveur…': 'Inaunganisha na seva…',
    'Le serveur répond : {{models}} modèle(s), {{voices}} voix.':
        'Seva inajibu: modeli {{models}}, sauti {{voices}}.',
    'Le serveur ne liste ni modèle ni voix. Saisissez-les tels que le serveur les attend.':
        'Seva haiorodheshi modeli wala sauti. Ziandike jinsi seva inavyozitarajia.',
    'Choisissez une voix du serveur, ou saisissez son identifiant.':
        'Chagua sauti ya seva, au andika kitambulisho chake.',
    Femme: 'Kike',
    Homme: 'Kiume',
    Neutre: 'Isiyo na jinsia',
    'Automatique : {{model}}': 'Otomatiki: {{model}}',
    'Laissez vide pour lire chaque document avec le modèle de sa langue.':
        'Acha tupu ili kusoma kila hati kwa modeli ya lugha yake.',
    'Toute voix peut lire toutes les langues des modèles avec lesquels elle fonctionne.':
        'Sauti yoyote inaweza kusoma lugha zote za modeli inazofanya nazo kazi.',
    'Les voix clonées ne fonctionnent qu’avec ces modèles : {{models}}.':
        'Sauti zilizonakiliwa hufanya kazi na modeli hizi tu: {{models}}.',
    'Le serveur ne propose pas la voix « {{voice}} ». La lecture échouera : choisissez une voix de la liste.':
        'Seva haitoi sauti “{{voice}}”. Usomaji utashindwa: chagua sauti kutoka kwenye orodha.',
    'Le serveur ne propose pas le modèle « {{model}} ». La lecture échouera : choisissez un modèle de la liste.':
        'Seva haitoi modeli “{{model}}”. Usomaji utashindwa: chagua modeli kutoka kwenye orodha.',
    'La voix « {{voice}} » ne peut pas lire la langue de ce texte ({{language}}). Choisissez une autre voix.':
        'Sauti “{{voice}}” haiwezi kusoma lugha ya maandishi haya ({{language}}). Chagua sauti nyingine.',
    'La voix « {{voice}} » ne fonctionne pas avec le modèle « {{model}} » : le serveur refusera de lire.':
        'Sauti “{{voice}}” haifanyi kazi na modeli “{{model}}”: seva itakataa kusoma.',
    'Le modèle « {{model}} » lit en {{modelLanguage}}, pas dans la langue de ce texte ({{language}}). Choisissez « Automatique » ou un modèle de cette langue.':
        'Modeli “{{model}}” inasoma {{modelLanguage}}, si lugha ya maandishi haya ({{language}}). Chagua “Otomatiki” au modeli ya lugha hii.',
    'Aucun modèle du serveur ne lit la langue de ce texte ({{language}}). Le modèle « {{model}} » le lira.':
        'Hakuna modeli ya seva inayosoma lugha ya maandishi haya ({{language}}). Modeli “{{model}}” itayasoma.',
    'Voix par défaut du serveur': 'Sauti chaguo-msingi ya seva',
    'Autres voix': 'Sauti nyingine',
    'Ajouter une voix clonée': 'Ongeza sauti iliyonakiliwa',
    'Créer la voix': 'Unda sauti',
    'Nom de la voix': 'Jina la sauti',
    'Par exemple : Voix de Papa': 'Kwa mfano: Sauti ya Baba',
    'Extrait de la voix': 'Sampuli ya sauti',
    'Un enregistrement clair de 10 à 20 secondes, une seule personne qui parle (WAV, MP3, M4A, OGG ou WebM).':
        'Rekodi safi ya sekunde 10 hadi 20 ya mtu mmoja anayeongea (WAV, MP3, M4A, OGG au WebM).',
    'Enregistrement du consentement': 'Rekodi ya idhini',
    'Le serveur demande que la personne lise cette phrase à voix haute pour donner son accord.':
        'Seva inaomba mtu huyo asome sentensi hii kwa sauti ili kutoa idhini yake.',
    'Le serveur ne donne pas de phrase : enregistrez la personne qui dit autoriser la création de sa voix.':
        'Seva haitoi sentensi: rekodi mtu huyo akisema anaruhusu sauti yake iundwe.',
    "J'ai l'autorisation de cette personne pour cloner sa voix.":
        'Nina ruhusa ya mtu huyu kunakili sauti yake.',
    'Le fichier dépasse 10 Mo.': 'Faili ni kubwa kuliko MB 10.',
    Clonée: 'Imenakiliwa',
    "L'adresse ne doit contenir ni identifiants, ni paramètres après « ? », ni « # ».":
        'Anwani isiwe na vitambulisho vya kuingia, vigezo baada ya “?”, wala “#”.',
    'Ce serveur de voix ne permet pas de cloner des voix.':
        'Seva hii ya sauti hairuhusu kunakili sauti.',
    "Le clonage de voix n'est pas activé pour ce compte OpenAI.":
        'Kunakili sauti hakujawezeshwa kwa akaunti hii ya OpenAI.',
    'Serveur compatible OpenAI': 'Seva inayooana na OpenAI',
    'Lit avec votre propre serveur de voix compatible OpenAI, par exemple auto-hébergé (Pocket TTS, Kokoro, Speaches…). Indiquez son adresse ci-dessous.':
        'Inasoma kwa seva yako ya sauti inayooana na OpenAI, kwa mfano unayoiendesha mwenyewe (Pocket TTS, Kokoro, Speaches…). Andika anwani yake hapa chini.',
    "L'adresse de votre serveur de voix compatible OpenAI, qui se termine en général par /v1.":
        'Anwani ya seva yako ya sauti inayooana na OpenAI, ambayo kwa kawaida huishia na /v1.',
    "Facultative : laissez vide si votre serveur n'en demande pas.":
        'Si lazima: iache tupu ikiwa seva yako haiombi.',
    "Indiquez l'adresse de votre serveur de voix pour commencer, par exemple {{example}}.":
        'Andika anwani ya seva yako ya sauti ili kuanza, kwa mfano {{example}}.',
    "Le serveur compatible OpenAI n'est pas configuré. Indiquez son adresse dans les paramètres de Lecture audio.":
        'Seva inayooana na OpenAI haijawekwa. Andika anwani yake katika mipangilio ya Kusoma kwa sauti.',
    'Le service de voix Edge est momentanément surchargé. Réessayez dans un instant.':
        'Huduma ya sauti ya Edge ina shughuli nyingi kwa sasa. Jaribu tena baada ya muda mfupi.',
    'Connexion internet indisponible. Vérifiez votre connexion et réessayez.':
        'Hakuna muunganisho wa intaneti. Angalia muunganisho wako kisha ujaribu tena.',
    'La lecture audio a échoué. Vérifiez la configuration du fournisseur.':
        'Usomaji wa sauti umeshindwa. Angalia usanidi wa mtoa huduma.',

    // ── History ──
    'Aucune historique': 'Hakuna historia',

    // ── Search ──
    'Votre recherche doit comporter au moins trois caractères':
        'Utafutaji wako lazima uwe na angalau herufi tatu',
    'Erreur lors de la recherche': 'Hitilafu wakati wa kutafuta',

    // ── Search corpus ──
    Livres: 'Vitabu',
    Livre: 'Kitabu',
    'Chercher dans': 'Tafuta katika',
    'Mode de recherche': 'Hali ya utafutaji',
    'Trouvé dans {{count}} chapitre': 'Imepatikana katika sura {{count}}',
    'Trouvé dans {{count}} chapitres': 'Imepatikana katika sura {{count}}',
    'Texte des livres non téléchargé : {{languages}}':
        'Maandishi ya vitabu hayajapakuliwa: {{languages}}',
    'Téléchargez-le depuis l’onglet Livres de la barre latérale pour chercher dans ces livres.':
        'Yapakue kutoka kichupo cha Vitabu kwenye upau wa pembeni ili kutafuta katika vitabu hivi.',

    // ── Subject ──
    'Créer un sujet': 'Unda mada',
    'Nom sujet': 'Jina la mada',
    Enregistrer: 'Hifadhi',
    'Erreur lors du chargement des sujets': 'Hitilafu wakati wa kupakia mada',
    'Erreur lors du chargement des éléments du sujet':
        'Hitilafu wakati wa kupakia vipengele vya mada',
    'Erreur lors de la réorganisation des références':
        'Hitilafu wakati wa kupanga upya marejeo ya mada',
    'Sujet créé': 'Mada imeundwa',
    'Un sujet avec ce nom existe déjà.': 'Mada yenye jina hili tayari ipo.',
    'Sujet introuvable': 'Mada haikupatikana',
    'Renommer le sujet': 'Badili jina la mada',
    'Sujet renommé': 'Mada imebadiliwa jina',
    Supprimé: 'Imefutwa',
    'Aucune référence trouvée dans le sujet: {{name}}':
        'Hakuna rejeo lililopatikana kwenye mada: {{name}}',

    // ── Backup tab ──
    'Connectez-vous avec Google pour sauvegarder vos données sur Google Drive.':
        'Ingia kwa Google ili kuhifadhi data zako kwenye Google Drive.',
    'Vos données seront restaurées automatiquement lors de la connexion.':
        'Data zako zitarejeshwa kiotomatiki unapoingia.',
    'Connexion Google': 'Kuingia kwa Google',
    'Synchronisation automatique': 'Usawazishaji wa kiotomatiki',
    'Dernière synchronisation : {{time}}': 'Usawazishaji wa mwisho: {{time}}',
    'Accès limité': 'Ufikiaji mdogo',
    "Reconnectez-vous et assurez-vous d'avoir autorisé l'accès demandé en cochant les cases qui s'afficheront.":
        'Ingia tena na uhakikishe umeruhusu ufikiaji unaohitajika kwa kuweka alama kwenye visanduku vitakavyoonekana.',
    'Erreur de synchronisation': 'Hitilafu ya usawazishaji',
    'Connexion réussie. Synchronisation en arrière-plan...':
        'Muunganisho umefaulu. Inasawazisha chinichini...',
    "Une erreur s'est produite lors de la connexion, réessayez plus tard":
        'Hitilafu imetokea wakati wa kuingia, jaribu tena baadaye',
    "Connexion refusée : vous devez autoriser tous les accès demandés. Reconnectez-vous et cochez toutes les cases d'autorisation.":
        'Muunganisho umekataliwa: lazima uidhinishe ufikiaji wote unaohitajika. Unganisha tena na uweke alama kwenye visanduku vyote vya idhini.',
    'Synchronisation activée': 'Usawazishaji umewashwa',
    Déconnexion: 'Toka',
    'Se déconnecter de Google ?': 'Toka kwenye Google?',
    'La synchronisation sera arrêtée et les données de connexion supprimées.':
        'Usawazishaji utasimamishwa na data ya kuingia itafutwa.',
    'Vos données locales seront conservées.': 'Data zako za ndani zitaendelea kuwepo.',
    'Déconnexion réussie': 'Umetoka kwa mafanikio',
    "Une erreur s'est produite lors de la déconnexion, réessayez plus tard":
        'Hitilafu imetokea wakati wa kutoka, jaribu tena baadaye',
    'Vous êtes connecté maintenant et pouvez fermer cette page.':
        'Sasa umeunganishwa na unaweza kufunga ukurasa huu.',
    "L'autorisation a échoué. Veuillez réessayer depuis l'application.":
        'Uidhinishaji umeshindwa. Tafadhali jaribu tena kutoka kwenye programu.',
    'Début de la récupération des données': 'Kuanza kurejesha data',
    'Préparation de la restauration des données': 'Kuandaa urejeshaji wa data',
    "Une erreur s'est produite lors de la restauration, veuillez réessayer plus tard":
        'Hitilafu imetokea wakati wa urejeshaji, tafadhali jaribu tena baadaye',
    'Vos données ont été restaurées avec succès.': 'Data zako zimerejeshwa kwa mafanikio.',
    "Redémarrer l'application": 'Anzisha upya programu',
    Restauration: 'Urejeshaji',
    'de données': 'wa data',

    // ── Update tab ──
    "Mise à jour de l'application": 'Sasisho la programu',
    'Une nouvelle version est disponible. Cliquez sur le bouton ci-dessous pour démarrer le processus de mise à jour.':
        'Toleo jipya linapatikana. Bofya kitufe kilicho hapa chini ili kuanza mchakato wa kusasisha.',
    'Téléchargement de la mise à jour': 'Inapakua sasisho',
    'Téléchargement terminé': 'Upakuaji umekamilika',
    "Veuillez cliquer sur le bouton d'installation ci-dessous pour installer la mise à jour.":
        'Tafadhali bofya kitufe cha usakinishaji hapa chini ili kusakinisha sasisho.',
    'Erreur !': 'Hitilafu!',
    "Une erreur s'est produite lors de la mise à jour, veuillez réessayer plus tard.":
        'Hitilafu imetokea wakati wa kusasisha, tafadhali jaribu tena baadaye.',
    'Aucune mise à jour disponible': 'Hakuna sasisho linalopatikana',
    "Vous utilisez déjà la dernière version de l'application.":
        'Tayari unatumia toleo la hivi karibuni la programu.',
    Vérifier: 'Angalia',
    'Vérification des mises à jour...': 'Inaangalia masasisho...',
    'Mettre à jour': 'Sasisha',
    'Installer la mise à jour': 'Sakinisha sasisho',
    'Mise à jour disponible': 'Sasisho linapatikana',
    'La version {{version}} est disponible.': 'Toleo {{version}} linapatikana.',
    'Une nouvelle version est disponible.': 'Toleo jipya linapatikana.',
    'Voir la mise à jour': 'Tazama sasisho',
    'Mise à jour prête': 'Sasisho liko tayari',
    "La mise à jour a été téléchargée. Elle sera installée au prochain redémarrage, ou vous pouvez l'installer maintenant.":
        'Sasisho limepakuliwa. Litasakinishwa kwenye kuwasha upya ijayo, au unaweza kulisakinisha sasa.',
    'Redémarrer et installer': 'Anzisha upya na usakinishe',
    'Aucune vérification effectuée': 'Hakuna ukaguzi uliofanywa',
    'Vérifiez si une nouvelle version est disponible.': 'Angalia kama toleo jipya linapatikana.',
    'Préparation du téléchargement...': 'Inaandaa upakuaji...',
    'Mise à jour automatique indisponible': 'Sasisho la kiotomatiki halipatikani',
    "Les mises à jour automatiques sont disponibles uniquement dans l'application installée.":
        'Masasisho ya kiotomatiki yanapatikana tu katika programu iliyosakinishwa.',
    'Version actuelle': 'Toleo la sasa',
    'Nouvelle version': 'Toleo jipya',
    "La mise à jour automatique n'est pas prise en charge pour votre type d'installation. Veuillez télécharger la dernière version depuis le site.":
        'Masasisho ya kiotomatiki hayatumiki kwa aina yako ya usakinishaji. Tafadhali pakua toleo jipya zaidi kutoka kwenye tovuti.',
    "Votre mot de passe administrateur sera demandé pour terminer l'installation.":
        'Nenosiri lako la msimamizi litaombwa ili kukamilisha usakinishaji.',

    // ── Language manager modal ──
    'Supprimer cette langue ?': 'Futa lugha hii?',
    'Les données de cette langue seront supprimées du disque.':
        'Data ya lugha hii itafutwa kutoka kwenye diski.',
    Supprimer: 'Futa',
    Annuler: 'Ghairi',
    'Langue téléchargée avec succès': 'Lugha imepakuliwa kwa mafanikio',
    'Langue mise à jour avec succès': 'Lugha imesasishwa kwa mafanikio',
    'Téléchargez une langue pour commencer': 'Pakua lugha ili kuanza',
    'Rechercher une langue...': 'Tafuta lugha...',
    'Aucune langue trouvée': 'Hakuna lugha iliyopatikana',
    'Mes langues': 'Lugha zangu',
    Disponibles: 'Zinazopatikana',
    'Échec de la sélection de la langue': 'Imeshindwa kuchagua lugha',
    'Langue supprimée': 'Lugha imefutwa',

    // ── Custom documents modal ──
    'Documents ajoutés': 'Nyaraka zilizoongezwa',
    'Erreur lors du chargement des documents': 'Hitilafu wakati wa kupakia nyaraka',
    'Rechercher...': 'Tafuta...',
    Ajouter: 'Ongeza',
    'Nom du document': 'Jina la waraka',
    'Ce nom existe déjà': 'Jina hili tayari lipo',
    'Seul le format PDF est pris en charge.': 'Muundo wa PDF tu ndio unaotumika.',
    'Un document avec ce nom existe déjà.': 'Waraka wenye jina hili tayari upo.',
    'Choisir un fichier PDF': 'Chagua faili ya PDF',
    'Document supprimé': 'Waraka umefutwa',
    'Langue du document': 'Lugha ya waraka',
    'Langue modifiée': 'Lugha imebadilishwa',
    'Traitement...': 'Inachakata...',
    Retour: 'Rudi',
    "Erreur lors de l'extraction du document.": 'Hitilafu wakati wa kutoa waraka.',
    'Document ajouté': 'Waraka umeongezwa',

    // ── Highlight modal ──
    Souligner: 'Angazia',
    Couleur: 'Rangi',
    Jaune: 'Njano',
    Vert: 'Kijani',
    Bleu: 'Bluu',
    'Vert clair': 'Kijani hafifu',
    'Bleu ciel': 'Bluu ya anga',
    Rose: 'Waridi',
    Orange: 'Machungwa',
    Violet: 'Zambarau',
    Turquoise: 'Turukwasi',
    Rouge: 'Nyekundu',
    Menthe: 'Mnanaa',
    Pêche: 'Pichi',
    Lavande: 'Lavenda',
    Corail: 'Matumbawe',
    Cyan: 'Samawati',
    Lime: 'Limau',
    Commentaire: 'Maoni',
    'Ajouter un commentaire (optionnel)': 'Ongeza maoni (hiari)',
    'Surlignage enregistré': 'Uangaziaji umehifadhiwa',
    "Erreur lors de l'enregistrement": 'Hitilafu wakati wa kuhifadhi',

    // ── Document audio player ──
    'Langue: {{name}}': 'Lugha: {{name}}',

    // ── Bible version selector ──

    // ── Delete button ──
    'Confirmer la suppression?': 'Thibitisha kufuta?',
    Oui: 'Ndiyo',
    Non: 'Hapana',

    // ── Note references modal ──
    'Lier ce paragraphe à une référence de la note :': 'Unganisha aya hii na rejeo la kidokezo:',
    "Aucune note n'est actuellement sélectionnée": 'Hakuna kidokezo kilichochaguliwa kwa sasa',
    'Aucune référence disponible': 'Hakuna rejeo linalopatikana',
    'Lié à : {{title}}': 'Imeunganishwa na: {{title}}',
    'Aucun document attribué': 'Hakuna waraka uliowekwa',
    'Ajouter à cette référence': 'Ongeza kwenye rejeo hili',
    'Ajouté à la note': 'Imeongezwa kwenye kidokezo',
    "Erreur lors de l'ajout à la note": 'Hitilafu wakati wa kuongeza kwenye kidokezo',

    // ── Other traductions modal ──
    'Traductions du document: {{title}}': 'Tafsiri za waraka: {{title}}',
    'Sources de traduction': 'Vyanzo vya tafsiri',
    'Traduction {{id}}': 'Tafsiri {{id}}',
    'Basculer vers cette traduction': 'Badilisha hadi tafsiri hii',
    'Autres langues': 'Lugha nyingine',
    'Langue: {{code}}': 'Lugha: {{code}}',
    'Ouvrir le document': 'Fungua waraka',
    'Aucune autre traduction disponible': 'Hakuna tafsiri nyingine inayopatikana',

    // ── Subject select modal ──
    'Choiser un sujet': 'Chagua mada',
    'Choisir un sujet': 'Chagua mada',
    'Ajouté au sujet': 'Imeongezwa kwenye mada',
    "Erreur lors de l'ajout au sujet": 'Hitilafu wakati wa kuongeza kwenye mada',

    // ── Document tabs ──
    'Fermer tous les onglets': 'Funga vichupo vyote',
    'Voulez-vous vraiment fermer tous les onglets ?': 'Je, kweli unataka kufunga vichupo vyote?',
    'Tout fermer': 'Funga vyote',
    Fermer: 'Funga',
    'Fermer les autres': 'Funga vingine',
    'Fermer à droite': 'Funga vilivyo kulia',

    // ── Sync listener ──
    'Session Google expirée. Le compte a été déconnecté. Reconnectez-vous dans les paramètres de sauvegarde.':
        'Kikao cha Google kimeisha muda wake. Akaunti imetenganishwa. Tafadhali unganisha tena katika mipangilio ya hifadhi nakala.',

    // ── Layout ──
    'Chargement des données...': 'Inapakia data...',
    'Synchronisation en cours...': 'Inasawazisha...',
    'Synchronisation... {{processed}}/{{total}}': 'Inasawazisha... {{processed}}/{{total}}',

    // ── Paragraph navigator modal ──
    'Sélectionnez un paragraphe': 'Chagua aya',
    'Aucun paragraphe': 'Hakuna aya',
    'Sélectionnez un verset': 'Chagua mstari',
    'Aucun verset': 'Hakuna mistari',

    // ── Sermon paragraph ──
    'Surlignage supprimé': 'Uangaziaji umefutwa',
    'Erreur lors de la suppression': 'Hitilafu wakati wa kufuta',
    'Supprimer le surlignage': 'Futa uangaziaji',

    // ── Sermon header ──
    Pause: 'Sitisha',
    Écouter: 'Sikiliza',
    "Écouter l'audio": 'Sikiliza sauti',
    'Pause audio': 'Sitisha sauti',
    Traductions: 'Tafsiri',
    Rechercher: 'Tafuta',

    // ── Bible document view ──
    'Chapitre {{chapter}}': 'Sura {{chapter}}',
    'Chapitre précédent': 'Sura iliyotangulia',
    'Chapitre suivant': 'Sura inayofuata',

    // ── Search result list ──
    'Trouvé dans {{count}} document': 'Imepatikana katika waraka {{count}}',
    'Trouvé dans {{count}} documents': 'Imepatikana katika nyaraka {{count}}',
    'page ({{current}}/{{total}})': 'ukurasa ({{current}}/{{total}})',
    'Aucun résultat trouvé': 'Hakuna matokeo yaliyopatikana',

    // ── Bible search ──
    'Nouveau Testament': 'Agano Jipya',
    'Ancien Testament': 'Agano la Kale',
    'Trouvé dans {{count}} verset': 'Imepatikana katika mstari {{count}}',
    'Trouvé dans {{count}} versets': 'Imepatikana katika mistari {{count}}',

    // ── Bible content ──
    'Aucune Bible disponible pour cette langue': 'Hakuna Biblia inayopatikana kwa lugha hii',
    'Aucune version biblique active disponible.':
        'Hakuna toleo la Biblia linalotumika linalopatikana.',
    Ancien: 'Kale',
    Testament: 'Agano',

    // ── Books ──
    '1 chapitre': 'Sura moja',
    '{{count}} chapitres': 'Jumla ya sura {{count}}',
    '1 pierre': 'Jiwe moja',
    '{{count}} pierres': 'Jumla ya mawe {{count}}',
    'Ce livre n’existe pas en texte dans votre langue. Il est affiché en {{language}}.':
        'Kitabu hiki hakina maandishi katika lugha yako. Kinaonyeshwa kwa {{language}}.',
    'Impossible de charger les livres': 'Imeshindwa kupakia vitabu',
    'Aucun livre disponible': 'Hakuna vitabu vinavyopatikana',
    'Nouvelle version du texte': 'Toleo jipya la maandishi',
    'Mise à jour du texte…': 'Inasasisha maandishi…',
    'La mise à jour a échoué.': 'Kusasisha kumeshindwa.',
    'Le téléchargement a échoué.': 'Upakuaji umeshindwa.',
    'Texte des livres non téléchargé': 'Maandishi ya vitabu hayajapakuliwa',
    'Téléchargement du texte…': 'Inapakua maandishi…',
    'Préparation…': 'Inaandaa…',
    'Installation…': 'Inasakinisha…',
    '{{done}} sur {{total}}': '{{done}} kati ya {{total}}',
    '{{percent}} %': '{{percent}}%',
    'Vérifiez votre connexion Internet, puis réessayez.':
        'Angalia muunganisho wako wa Intaneti, kisha ujaribu tena.',
    'Le texte des livres est prêt': 'Maandishi ya vitabu yako tayari',
    'Texte des livres mis à jour': 'Maandishi ya vitabu yamesasishwa',
    'Le texte actuel reste utilisable.': 'Maandishi ya sasa bado yanaweza kutumika.',
    'Télécharger ({{size}})': 'Pakua ({{size}})',
    Chapitre: 'Sura',
    'Rechercher un chapitre': 'Tafuta sura',
    'Impossible de charger les chapitres': 'Imeshindwa kupakia sura',
    'Aucun chapitre trouvé': 'Hakuna sura iliyopatikana',
    'Sections du chapitre': 'Sehemu za sura',
    'Ce chapitre n’a pas de sections': 'Sura hii haina sehemu',
    'Aller à la page': 'Nenda kwenye ukurasa',
    Page: 'Ukurasa',
    Aller: 'Nenda',
    'Numéro de page': 'Namba ya ukurasa',
    'Pages de ce chapitre': 'Kurasa za sura hii',
    'Ce chapitre n’a pas de pages imprimées': 'Sura hii haina kurasa zilizochapishwa',
    'Toute page du livre, de {{first}} à {{last}}':
        'Ukurasa wowote wa kitabu, kuanzia {{first}} hadi {{last}}',
    'Saisissez un numéro de page de {{first}} à {{last}}.':
        'Andika namba ya ukurasa kuanzia {{first}} hadi {{last}}.',
    'La page {{page}} n’est pas dans ce livre. Choisissez une page de {{first}} à {{last}}.':
        'Ukurasa {{page}} haumo katika kitabu hiki. Chagua ukurasa kuanzia {{first}} hadi {{last}}.',
    'Le texte de ce livre n’est pas téléchargé': 'Maandishi ya kitabu hiki hayajapakuliwa',
    'Téléchargez le texte pour lire ce chapitre.': 'Pakua maandishi ili usome sura hii.',
    'Cette prédication n’est plus disponible dans cette langue':
        'Hubiri hili halipatikani tena kwa lugha hii',
    'Mettez à jour la langue dans Paramètres › Bibliothèque.':
        'Sasisha lugha kwenye Mipangilio › Maktaba.',
    'Ce chapitre est introuvable': 'Sura hii haipatikani',
    'Ce passage du livre est introuvable dans la bibliothèque.':
        'Kifungu hiki cha kitabu hakimo maktabani.',
    'Livre introuvable dans la bibliothèque': 'Kitabu hakimo maktabani',
    'Page seule : passage ambigu': 'Ukurasa pekee: kifungu hakieleweki',
    'Chapitre introuvable': 'Sura haikupatikana',
    'Pierre absente de votre édition': 'Jiwe halimo katika toleo lako',
    'Impossible de charger ce chapitre': 'Imeshindwa kupakia sura hii',
    "Cette prédication n'est pas dans la bibliothèque": 'Mahubiri haya hayamo maktabani',
    'Ouvrir la prédication « {{title}} »': 'Fungua mahubiri “{{title}}”',
    matin: 'asubuhi',
    'après-midi': 'mchana',
    soir: 'jioni',

    // ── Notes ──
    'Erreur lors du chargement des notes': 'Hitilafu wakati wa kupakia vidokezo',
    'Note supprimée': 'Kidokezo kimefutwa',
    'Note introuvable ou vide': 'Kidokezo hakikupatikana au kiko tupu',
    'Aucun modèle Sherpa-ONNX installé': 'Hakuna mfano wa Sherpa-ONNX uliosakinishwa',
    'Aucun modèle local GGUF trouvé dans ~/.wmb-table/ai-models.':
        'Hakuna mfano wa ndani wa GGUF uliopatikana katika ~/.wmb-table/ai-models.',
    'Le modèle local n\u2019est pas chargé.': 'Mfano wa ndani haujapakiwa.',
    'Erreur lors de la création de la note': 'Hitilafu wakati wa kuunda kidokezo',
    'Nouvelle note': 'Kidokezo kipya',
    'Aucune note': 'Hakuna vidokezo',

    // ── Inline search bar ──
    'Aller au paragraphe': 'Nenda kwenye aya',

    // ── Document types from newer versions ──
    'Ce document nécessite une version plus récente de Wmb Table.':
        'Hati hii inahitaji toleo jipya zaidi la Wmb Table.',

    // ── Langue label ──
    'Langue:': 'Lugha:',

    // ── Sermon content header ──
    'Date:': 'Tarehe:',
    'Traduction:': 'Tafsiri:',

    // ── Search input ──
    'Au moins un mot': 'Angalau neno moja',
    'Tous les mots': 'Maneno yote',
    'Phrase exacte': 'Kifungu halisi',
    'Faites vos recherches ici': 'Tafuta hapa',

    // ── Search result item ──
    '{{count}} correspondance': 'mfanano {{count}}',
    '{{count}} correspondances': 'mifanano {{count}}',
    'Voir moins': 'Ona kidogo',
    'Voir tout ({{count}})': 'Ona yote ({{count}})',

    // ── Editor ──
    'Le nom entré est invalid': 'Jina lililoingizwa si sahihi',
    Modifié: 'Imerekebishwa',
    Enregistré: 'Imehifadhiwa',
    Alerte: 'Tahadhari',
    "Semble que votre note n'a pas de contenu, si vous continuez cette note sera inconsidérée et elle sera supprimée":
        'Inaonekana kidokezo chako hakina maudhui; ukiendelea, kidokezo hiki kitapuzwa na kitafutwa',
    Continuer: 'Endelea',
    'Activer le mode lecture': 'Washa hali ya kusoma',
    'Désactiver le mode lecture': 'Zima hali ya kusoma',
    Exporter: 'Hamisha',
    'Exporter au format PDF': 'Hamisha kama PDF',
    'Exporter au format DOCX': 'Hamisha kama DOCX',
    'Exporter en PDF': 'Hamisha kama PDF',
    "Erreur lors de l'export PDF": 'Hitilafu wakati wa kuhamisha PDF',
    'PDF exporté avec succès': 'PDF imehamishwa kwa mafanikio',
    'La référence est invalide': 'Rejeo si sahihi',
    'La référence biblique est invalide': 'Rejeo la Biblia si sahihi',
    'Référence supprimée': 'Rejeo limefutwa',
    'Cliquez droit sur une référence pour la supprimer': 'Bofya kulia kwenye rejeo ili kulifuta',
    'Référence sermon: {{label}}': 'Rejeo la mahubiri: {{label}}',
    'Référence Bible: {{label}}': 'Rejeo la Biblia: {{label}}',
    'Aucune sélection trouvée pour la référence': 'Hakuna chaguo lililopatikana kwa rejeo',
    'Référence sermon': 'Rejeo la mahubiri',
    'Référence Bible': 'Rejeo la Biblia',
    'Supprimer la référence': 'Futa rejeo',
    Français: 'Kifaransa',
    English: 'Kiingereza',

    // ── References modal ──
    'Référence: {{label}}': 'Rejeo: {{label}}',
    "Aucun document n'a été attribué pour cette référence":
        'Hakuna waraka uliowekwa kwa rejeo hili',
    'Verset supprimé': 'Mstari umefutwa',
    'Le verset cliqué existe déjà dans la références !':
        'Mstari uliobofywa tayari upo kwenye marejeo!',
    'Verset ajouté': 'Mstari umeongezwa',
    'Aucun verset sélectionné': 'Hakuna mstari uliochaguliwa',
    'Ajouter des versets': 'Ongeza mistari',

    // ── Error boundary ──
    "Une erreur inattendue s'est produite": 'Hitilafu isiyotarajiwa imetokea',
    "Recharger l'application": 'Pakia tena programu',

    // ── Native menu ──
    '&Fichier': '&Faili',
    '&Fermer': '&Toka',
    Éditer: 'Hariri',
    Défaire: 'Tendua',
    Refaire: 'Rudia',
    Couper: 'Kata',
    Copier: 'Nakili',
    Coller: 'Bandika',
    'Tout sélectionner': 'Chagua yote',
    '&Vue': '&Mwonekano',
    'Basculer la barre latérale': 'Badilisha upau wa pembeni',
    'Changer de menu': 'Badilisha menyu',
    "Changer d'option": 'Badilisha chaguo',
    'Mode lecture': 'Hali ya kusoma',
    'Quitter le mode lecture': 'Toka kwenye hali ya kusoma',
    'Basculer en plein écran': 'Badilisha skrini nzima',
    Aide: 'Msaada',
    Documentation: 'Nyaraka',
    'Nous contacter': 'Wasiliana nasi',
    'À propos': 'Kuhusu',
    Produit: 'Bidhaa',
    'Site web': 'Tovuti',
    Auteur: 'Mwandishi',
    Licence: 'Leseni',
    "Aujourd'hui": 'Leo',
    'Aucun document consulté ce jour': 'Hakuna waraka uliofunguliwa leo',
    Renommer: 'Badili jina',
    Traduction: 'Tafsiri',
    'Texte copié': 'Maandishi yamenakiliwa',
    'Copier le texte sélectionné': 'Nakili maandishi yaliyochaguliwa',
    'Impossible de copier le texte.': 'Imeshindikana kunakili maandishi.',
    'Sélectionnez du texte à souligner': 'Chagua maandishi ya kuangazia',
    'Ajouter au sujet': 'Ongeza kwenye mada',
    'Ajouter à la note': 'Ongeza kwenye kidokezo',
    'Trouver des prédications similaires': 'Pata mahubiri yanayofanana',
    'Prédications similaires': 'Mahubiri yanayofanana',
    'Aucune prédication similaire trouvée': 'Hakuna mahubiri yanayofanana yaliyopatikana',
    Prédication: 'Hubiri',
    Document: 'Waraka',
    Référence: 'Rejeo',
    'Sauvegarde de données': 'Inahifadhi data',
    'Restauration de données': 'Inarejesha data',

    // ── General ──
    sermons: 'mahubiri',
    disponible: 'inapatikana',
    "Erreur lors de l'initialisation de l'application": 'Hitilafu wakati wa kuanzisha programu',
    'Une erreur inattendue est survenue.': 'Hitilafu isiyotarajiwa imetokea.',
    'Mémoriser la position de lecture': 'Kumbuka mahali pa kusoma',
    "Rouvrez un document là où vous l'aviez laissé la dernière fois.":
        'Fungua tena waraka pale ulipoishia mara ya mwisho.',
    "Impossible d'enregistrer le paramètre": 'Haiwezekani kuhifadhi mpangilio',
    "Nombre maximum d'onglets": 'Idadi ya juu ya vichupo',
    'Les onglets les plus anciens seront fermés automatiquement lorsque la limite est atteinte ({{min}}-{{max}}).':
        'Vichupo vya zamani zaidi vitafungwa kiotomatiki kikomo kinapofikiwa ({{min}}-{{max}}).',
    chapitres: 'sura',
    chapitre: 'sura',

    // ── Welcome ──
    Commencer: 'Anza',
    'Bienvenue dans Wmb Table': 'Karibu kwenye Wmb Table',
    'Votre espace pour lire, étudier et préparer vos prédications.':
        'Nafasi yako ya kusoma, kujifunza na kuandaa mahubiri yako.',
    'Prédications et Bible': 'Mahubiri na Biblia',
    'Ouvrez les prédications et la Bible dans des onglets, naviguez par paragraphe.':
        'Fungua mahubiri na Biblia katika vichupo, na usogee kwa aya.',
    'Prenez des notes, classez vos passages par sujets avec des références.':
        'Andika vidokezo, panga vifungu vyako kwa mada pamoja na marejeo.',
    'Recherche complète': 'Utafutaji kamili',
    'Recherchez dans le contenu des prédications, la Bible et vos documents.':
        'Tafuta ndani ya maudhui ya mahubiri, Biblia na nyaraka zako.',
    'Surlignez les passages importants avec des couleurs et retrouvez-les facilement.':
        'Angazia vifungu muhimu kwa rangi na uvipate kwa urahisi.',
    'Écoutez les prédications avec plusieurs voix disponibles.':
        'Sikiliza mahubiri kwa sauti nyingi zinazopatikana.',
    'Posez des questions et obtenez des réponses avec des références cliquables.':
        'Uliza maswali na upate majibu yenye marejeo yanayobofyeka.',

    // ── Theme ──
    Apparence: 'Mwonekano',
    'Taille du texte': 'Ukubwa wa maandishi',
    "Langue de l'interface": 'Lugha ya kiolesura',
    "Détermine la langue des menus, boutons et messages de l'application.":
        'Hudhibiti lugha ya menyu, vitufe na ujumbe katika programu.',
    "Automatique suit la langue active de la bibliothèque quand elle est disponible pour l'interface.":
        'Kiotomatiki hufuata lugha hai ya maktaba inapopatikana kwa kiolesura.',
    'Langue active de la bibliothèque : {{libraryLanguage}}.':
        'Lugha hai ya maktaba: {{libraryLanguage}}.',
    "Langue de l'interface actuelle : {{uiLanguage}}.":
        'Lugha ya sasa ya kiolesura: {{uiLanguage}}.',
    "Comme la langue active de la bibliothèque n'est pas prise en charge pour l'interface, l'application utilise {{fallbackLanguage}}.":
        'Kwa kuwa lugha hai ya maktaba haitumiki kwenye kiolesura, programu hutumia {{fallbackLanguage}}.',
    "Aucune langue de bibliothèque n'est définie pour le moment.":
        'Hakuna lugha ya maktaba iliyowekwa kwa sasa.',
    "L'interface est verrouillée sur {{uiLanguage}}.":
        'Kiolesura kimefungwa kwenye {{uiLanguage}}.',
    'La langue active de la bibliothèque est aussi {{libraryLanguage}}.':
        'Lugha hai ya maktaba pia ni {{libraryLanguage}}.',
    "Utilisez Automatique si vous voulez garder la langue de l'interface synchronisée avec la langue active de la bibliothèque.":
        'Tumia Kiotomatiki ikiwa unataka kuweka lugha ya kiolesura ilingane na lugha hai ya maktaba.',
    'Automatique suit la langue active de la bibliothèque. Actuellement : {{uiLanguage}}.':
        'Kiotomatiki hufuata lugha hai ya maktaba. Kwa sasa: {{uiLanguage}}.',
    "La langue active de la bibliothèque, {{libraryLanguage}}, n'est pas disponible pour l'interface. L'application utilise {{fallbackLanguage}}.":
        'Lugha hai ya maktaba, {{libraryLanguage}}, haipatikani kwa kiolesura. Programu hutumia {{fallbackLanguage}}.',
    'Automatique utilise actuellement {{uiLanguage}}.':
        'Kiotomatiki kwa sasa hutumia {{uiLanguage}}.',
    "L'interface est fixée sur {{uiLanguage}}. Utilisez Automatique pour la garder synchronisée avec la bibliothèque.":
        'Kiolesura kimewekwa kwenye {{uiLanguage}}. Tumia Kiotomatiki kukiweka sawia na maktaba.',
    "L'interface est fixée sur {{uiLanguage}}. Bibliothèque : {{libraryLanguage}}.":
        'Kiolesura kimewekwa kwenye {{uiLanguage}}. Maktaba: {{libraryLanguage}}.',
    "L'interface est fixée sur {{uiLanguage}}.": 'Kiolesura kimewekwa kwenye {{uiLanguage}}.',
    Automatique: 'Kiotomatiki',
    Petit: 'Ndogo',
    Normal: 'Kawaida',
    Grand: 'Kubwa',
    'Très grand': 'Kubwa sana',
    Clair: 'Angavu',
    Sombre: 'Giza',
    Système: 'Mfumo',
    'Utilise le thème clair en journée et le thème sombre le soir.':
        'Hutumia mandhari angavu mchana na mandhari ya giza jioni.',
    "Suit automatiquement l'apparence définie par votre système.":
        'Hufuata kiotomatiki mwonekano uliowekwa na mfumo wako.',
    'Utilise toujours le thème clair.': 'Hutumia mandhari angavu kila wakati.',
    'Utilise toujours le thème sombre.': 'Hutumia mandhari ya giza kila wakati.',

    // ── Inline help ──
    'Comprendre cette page': 'Elewa ukurasa huu',
    'Regroupez vos versets et passages par thème.': 'Panga mistari na vifungu vyako kwa mada.',
    'À quoi servent les sujets ?': 'Mada hutumika kwa nini?',
    "Les sujets rassemblent des versets, passages de prédications et extraits de documents autour d'un même thème.":
        'Mada hukusanya mistari, vifungu vya mahubiri na sehemu za nyaraka zinazohusu mada moja.',
    'Créez un sujet pour chaque thème important que vous préparez.':
        'Tengeneza mada kwa kila jambo muhimu unaloandaa.',
    'Ajoutez des références depuis la lecture ou depuis la Bible.':
        'Ongeza marejeo kutoka kwenye usomaji au kutoka Biblia.',
    "Réorganisez les références dans l'ordre qui vous aide le mieux.":
        'Panga upya marejeo kwa mpangilio unaokusaidia zaidi.',
    'Utilisez plutôt les notes pour écrire vos idées longues, vos plans et vos commentaires personnels.':
        'Tumia vidokezo kuandika mawazo marefu, mipango na maoni yako binafsi.',
    'Gardez vos plans, idées et références dans un seul endroit.':
        'Hifadhi mipango, mawazo na marejeo yako mahali pamoja.',
    'À quoi servent les notes ?': 'Vidokezo hutumika kwa nini?',
    'Les notes gardent vos idées, plans et repères de préparation dans un seul endroit.':
        'Vidokezo huhifadhi mawazo yako, mipango na alama za maandalizi mahali pamoja.',
    'Créez une note par message, étude ou projet.':
        'Tengeneza dokezo moja kwa kila ujumbe, somo au mradi.',
    'Ajoutez des références vers la Bible ou les prédications pour retrouver la source plus tard.':
        'Ongeza marejeo ya Biblia au mahubiri ili upate chanzo tena baadaye.',
    'Utilisez les sujets pour classer des références, et les notes pour développer votre pensée.':
        'Tumia mada kupanga marejeo, na vidokezo kukuza mawazo yako.',
    'À quoi servent les réglages de Lecture audio ?':
        'Mipangilio ya usomaji wa sauti hutumika kwa nini?',
    'Cet onglet configure la voix qui lira vos prédications, chapitres bibliques et documents personnels.':
        'Kichupo hiki huweka sauti itakayosoma mahubiri, sura za Biblia na nyaraka zako binafsi.',
    'Choisissez un fournisseur et une voix.': 'Chagua mtoa huduma na sauti.',
    'Testez la lecture et ajustez la vitesse.': 'Jaribu usomaji na urekebishe kasi.',
    "Réglez le surlignage, l'introduction et le cache audio.":
        'Rekebisha uangaziaji, utangulizi na akiba ya sauti.',
    'Si vous voulez quelque chose de simple, gardez le fournisseur proposé puis testez une voix.':
        'Ukihitaji jambo rahisi, tumia mtoa huduma uliopendekezwa kisha ujaribu sauti.',
    "À quoi servent les réglages de l'assistant ?": 'Mipangilio ya msaidizi hutumika kwa nini?',
    "Cet onglet choisit le service d'IA de l'assistant et la façon dont il répond.":
        'Kichupo hiki huchagua huduma ya AI ya msaidizi na jinsi anavyojibu.',
    'Sélectionnez un fournisseur local, cloud ou personnalisé.':
        'Chagua mtoa huduma wa ndani, wa mtandaoni au maalum.',
    'Définissez la langue et le modèle utilisés pour les réponses.':
        'Weka lugha na modeli itakayotumiwa kwa majibu.',
    'Comment fonctionne la recherche ?': 'Utafutaji hufanya kazi vipi?',
    'Cette page recherche dans les prédications de votre bibliothèque et vous ramène directement au bon passage.':
        'Ukurasa huu hutafuta ndani ya mahubiri ya maktaba yako na hukurudisha moja kwa moja kwenye kifungu sahihi.',
    'Entrez au moins trois caractères pour lancer une recherche.':
        'Weka angalau herufi tatu ili kuanza utafutaji.',
    'Choisissez le mode selon que vous cherchez un mot, plusieurs mots ou une phrase exacte.':
        'Chagua hali kulingana na kama unatafuta neno moja, maneno kadhaa au kifungu halisi.',
    'Ouvrez un résultat pour aller directement au paragraphe correspondant.':
        'Fungua matokeo ili kwenda moja kwa moja kwenye aya inayolingana.',
    'Retrouvez rapidement un mot, une expression ou un thème dans les prédications.':
        'Pata haraka neno, kifungu au mada ndani ya mahubiri.',
    'À quoi servent les soulignages ?': 'Mwangazio hutumika kwa nini?',
    'Cette page rassemble tous les passages marqués pendant vos lectures.':
        'Ukurasa huu hukusanya vifungu vyote ulivyoviweka alama wakati wa kusoma.',
    'Retrouvez rapidement les passages importants que vous avez gardés.':
        'Pata haraka vifungu muhimu ulivyohifadhi.',
    'Filtrez par mot-clé dans le texte, le titre ou le commentaire.':
        'Chuja kwa neno kuu ndani ya maandishi, kichwa au maoni.',
    'Rouvrez le document exact ou exportez la liste en PDF.':
        'Fungua tena hati halisi au hamisha orodha kama PDF.',
    'Les soulignages se créent dans la vue de lecture, pas sur cette page.':
        'Mwangazio huundwa katika mwonekano wa usomaji, si katika ukurasa huu.',
    'Revoyez tous les passages marqués pendant vos lectures.':
        'Pitia tena vifungu vyote vilivyowekwa alama wakati wa kusoma.',
    'La Bible vous aide à ouvrir rapidement un chapitre dans la lecture, comparer les versions et retrouver un passage sans quitter votre préparation.':
        'Biblia inakusaidia kufungua kwa haraka sura katika mwonekano wa kusoma, kulinganisha matoleo na kupata kifungu bila kuondoka kwenye maandalizi yako.',
    "Elle sert de point d'entrée vers la lecture biblique dans l'application.":
        'Kinatumika kama njia ya kuingia kwenye usomaji wa Biblia ndani ya programu.',
    'Une fois le chapitre ouvert, vous profitez des outils de lecture du document.':
        'Sura ikishafunguliwa, unafaidika na zana za usomaji wa hati.',
    'Elle vous aide aussi à parcourir les livres, comparer les versions et lancer une recherche biblique dédiée.':
        'Pia kinakusaidia kupitia vitabu, kulinganisha matoleo na kuanzisha utafutaji maalum wa Biblia.',
    "C'est le chemin le plus direct pour ouvrir un livre ou un chapitre dans la vue de lecture.":
        'Hii ndiyo njia ya moja kwa moja zaidi ya kufungua kitabu au sura katika mwonekano wa kusoma.',
    'Utilisez cette page pour parcourir la Bible plus calmement.':
        'Tumia ukurasa huu kupitia Biblia kwa utulivu zaidi.',
    'Utilisez la barre latérale pour ouvrir vite un chapitre. Utilisez cette page quand vous voulez explorer, comparer ou rechercher plus précisément.':
        'Tumia upau wa pembeni kufungua sura kwa haraka. Tumia ukurasa huu unapotaka kuchunguza, kulinganisha au kutafuta kwa usahihi zaidi.',
    'Ce que cette fonction vous apporte': 'Kile kipengele hiki kinakupa',
    'Pour commencer': 'Ili kuanza',
    'Elle évite de refaire les mêmes recherches chaque fois que vous préparez un thème.':
        'Kinazuia kurudia utafutaji uleule kila unapokuwa unaandaa mada.',
    'Elle garde ensemble vos meilleures références bibliques et vos passages de prédications.':
        'Kinahifadhi pamoja marejeo yako bora ya Biblia na vifungu vya mahubiri.',
    "Elle vous aide à construire un ordre clair pour l'étude, la prédication ou l'export PDF.":
        'Kinakusaidia kujenga mpangilio ulio wazi kwa ajili ya somo, mahubiri au uhamishaji wa PDF.',
    "Elle aide à organiser vos références dans un ordre utile pour l'étude, la prédication ou l'export PDF.":
        'Kinasaidia kupanga marejeo yako katika mpangilio unaofaa kwa somo, mahubiri au uhamishaji wa PDF.',
    'Elle sert à développer votre pensée, vos plans et vos commentaires personnels.':
        'Kinatumika kukuza mawazo yako, mipango yako na maoni yako binafsi.',
    'Elle sert à développer vos idées, vos plans et vos commentaires personnels.':
        'Kinatumika kukuza mawazo yako, mipango yako na maoni yako binafsi.',
    'Elle vous aide à garder vos idées de préparation dans un espace plus libre que les sujets.':
        'Kinakusaidia kuhifadhi mawazo yako ya maandalizi katika nafasi iliyo huru zaidi kuliko mada.',
    'Elle vous offre un espace de préparation plus libre et plus personnel que les sujets.':
        'Kinakupa nafasi ya maandalizi iliyo huru zaidi na ya binafsi zaidi kuliko mada.',
    'Elle peut aussi contenir des références vers la Bible ou les prédications pour retrouver la source plus tard.':
        'Pia kinaweza kuwa na marejeo ya Biblia au mahubiri ili upate chanzo tena baadaye.',
    'Elle peut garder des références vers la Bible ou les prédications pour retrouver vos sources rapidement.':
        'Kinaweza kuhifadhi marejeo ya Biblia au mahubiri ili upate vyanzo vyako kwa haraka.',
    'Elle vous permet de confirmer rapidement un passage, comparer des versets et garder la Bible dans votre flux de travail.':
        'Kinakuwezesha kuthibitisha kifungu kwa haraka, kulinganisha mistari na kuweka Biblia ndani ya mtiririko wako wa kazi.',
    'Elle réunit la lecture, les versions bibliques et la recherche au même endroit.':
        'Kinakusanya usomaji, matoleo ya Biblia na utafutaji mahali pamoja.',
    "Elle permet d'écouter vos contenus au lieu de seulement les lire.":
        'Kinakuruhusu kusikiliza maudhui yako badala ya kuya­soma tu.',
    'Elle est utile pour suivre un texte, relire pendant un déplacement ou continuer votre étude en audio.':
        'Ni muhimu kufuatilia maandishi, kupitia tena ukiwa safarini au kuendelea na somo lako kwa sauti.',
    "Elle contrôle aussi l'expérience de lecture: voix, vitesse, surlignage et comportement audio.":
        'Pia kinadhibiti uzoefu wa kusikiliza: sauti, kasi, uangaziaji na tabia ya sauti.',
    "L'assistant peut aider à explorer un thème, retrouver des références et comparer plus vite plusieurs contenus.":
        'Msaidizi anaweza kusaidia kuchunguza mada, kupata marejeo na kulinganisha maudhui mengi kwa haraka.',
    'Cet onglet détermine quel service il utilise et dans quelle langue il travaille.':
        'Kichupo hiki kinaamua anatumia huduma gani na anafanya kazi kwa lugha gani.',
    'Vous pouvez choisir une solution locale, cloud ou personnalisée selon vos besoins.':
        'Unaweza kuchagua suluhisho la ndani, la mtandaoni au maalum kulingana na mahitaji yako.',
    'Ajoutez votre clé API si le service en demande une.':
        'Ongeza ufunguo wako wa API ikiwa huduma inauhitaji.',
    'Elle sert à retrouver rapidement un mot, un thème, un lieu ou une expression dans les prédications.':
        'Kinatumika kupata kwa haraka neno, mada, mahali au usemi ndani ya mahubiri.',
    'Elle évite de parcourir manuellement plusieurs documents quand vous savez déjà ce que vous cherchez.':
        'Kinazuia kupitia nyaraka nyingi kwa mkono wakati tayari unajua unachotafuta.',
    'Elle vous ramène directement au paragraphe utile quand vous ouvrez un résultat.':
        'Kinakurudisha moja kwa moja kwenye aya inayofaa unapofungua matokeo.',
    'Elle vous donne une vue unique de tous les passages importants que vous avez repérés.':
        'Kinakupa mwonekano mmoja wa vifungu vyote muhimu ulivyoviweka alama.',
    'Elle aide à revoir vos découvertes sans devoir rouvrir chaque document un par un.':
        'Kinasaidia kupitia tena uliyogundua bila kufungua upya kila hati moja moja.',
    'Elle permet aussi de filtrer, rouvrir la source exacte ou exporter la liste en PDF.':
        'Pia kinakuruhusu kuchuja, kufungua tena chanzo halisi au kuhamisha orodha kuwa PDF.',
    'Télécharger une version': 'Pakua toleo',
    "Télécharger d'autres versions": 'Pakua matoleo mengine',
    'Versions bibliques': 'Matoleo ya Biblia',
    'Utiliser cette version': 'Tumia toleo hili',
    'Téléchargement de {{name}}': 'Inapakua {{name}}',
    'Toutes les versions bibliques de cette langue sont installées.':
        'Matoleo yote ya Biblia ya lugha hii yamesakinishwa.',
    '{{count}} versions à télécharger': 'Matoleo {{count}} ya kupakua',

    // ── Notes editor toolbar (Tiptap) ──
    'Annuler la modification': 'Tendua',
    Rétablir: 'Rejesha',
    'Style de paragraphe': 'Mtindo wa aya',
    Police: 'Fonti',
    'Taille de la police': 'Saizi ya fonti',
    'Langue du texte': 'Lugha ya maandishi',
    Gras: 'Nzito',
    Italique: 'Mlazo',
    Souligné: 'Pigia mstari',
    Barré: 'Piga mstari katikati',
    Indice: 'Maandishi ya chini',
    Exposant: 'Maandishi ya juu',
    'Couleur du texte': 'Rangi ya maandishi',
    Surlignage: 'Angazia',
    'Aligner à gauche': 'Pangilia kushoto',
    Centrer: 'Weka katikati',
    'Aligner à droite': 'Pangilia kulia',
    Justifier: 'Sawazisha pande zote',
    'Liste à puces': 'Orodha yenye alama',
    'Liste numérotée': 'Orodha yenye nambari',
    'Liste de tâches': 'Orodha ya kazi',
    'Réduire le retrait': 'Punguza nafasi',
    'Augmenter le retrait': 'Ongeza nafasi',
    'Supprimer le lien': 'Ondoa kiungo',
    'Ajouter un lien': 'Ongeza kiungo',
    'Modifier le lien': 'Hariri kiungo',
    Citation: 'Nukuu',
    'Insérer un tableau': 'Ingiza jedwali',
    'Supprimer le tableau': 'Futa jedwali',
    'Ligne horizontale': 'Mstari mlalo',
    'Saut de page': 'Mwisho wa ukurasa',
    'Adresse du lien': 'Anwani ya kiungo',
    'Langue par défaut': 'Lugha chaguomsingi',
    'Par défaut': 'Chaguomsingi',
    'Titre {{n}}': 'Kichwa {{n}}',
    'Commencez à écrire votre note…': 'Anza kuandika maelezo yako…',
    'Code en ligne': 'Msimbo wa ndani',
    'Bloc de code': 'Kizuizi cha msimbo',
    'Effacer la mise en forme': 'Futa muundo',
    'Ajouter une ligne': 'Ongeza safu mlalo',
    'Ajouter une colonne': 'Ongeza safu wima',
    'Supprimer la ligne': 'Futa safu mlalo',
    'Supprimer la colonne': 'Futa safu wima',
    'Fusionner les cellules': 'Unganisha visanduku',
    'Séparer la cellule': 'Gawanya kisanduku',
    "La note n'a pas de contenu à exporter": 'Dokezo halina maudhui ya kuhamisha',
    "Impossible d'exporter la note en PDF": 'Imeshindikana kuhamisha dokezo kama PDF',
    "Impossible d'exporter la note en DOCX": 'Imeshindikana kuhamisha dokezo kama DOCX',

    // ── Misc UI labels ──
    'Aucun résultat pour "{{query}}"': 'Hakuna matokeo ya "{{query}}"',
    'Connexion réussie': 'Muunganisho umefanikiwa',
    'Échec de la connexion': 'Muunganisho umeshindikana',
    'Génération en cours': 'Uzalishaji unaendelea',
    "La version {{version}} est disponible. La mise à jour automatique n'est pas prise en charge pour votre type d'installation. Veuillez télécharger la nouvelle version depuis le site.":
        'Toleo {{version}} linapatikana. Sasisho la kiotomatiki halitumiki kwa aina yako ya usakinishaji. Tafadhali pakua toleo jipya kutoka kwenye tovuti.',
    Langue: 'Lugha',
    'Le chargement des anciens messages a échoué.': 'Imeshindikana kupakia ujumbe wa zamani.',
    'Connexion indisponible': 'Muunganisho haupatikani',
    'Impossible de contacter le serveur de mise à jour. Vérifiez votre connexion, puis réessayez.':
        'Imeshindikana kuwasiliana na seva ya masasisho. Angalia muunganisho wako kisha ujaribu tena.',
    'Rechercher une conversation': 'Tafuta mazungumzo',
    'La recherche de conversations a échoué.': 'Imeshindikana kutafuta mazungumzo.',
    "L'arrêt de la génération a échoué.": 'Imeshindikana kusimamisha uzalishaji.',
    "L'envoi du message a échoué.": 'Imeshindikana kutuma ujumbe.',
    'La création de la conversation a échoué.': 'Imeshindikana kuunda mazungumzo.',
    'Le message est trop long. Raccourcissez-le puis réessayez.':
        'Ujumbe ni mrefu mno. Ufupishe kisha ujaribu tena.',
    'Le chargement de la conversation a échoué.': 'Imeshindikana kupakia mazungumzo.',
    'Le chargement des anciennes conversations a échoué.':
        'Imeshindikana kupakia mazungumzo ya zamani.',
    'Le chargement des conversations a échoué.': 'Imeshindikana kupakia mazungumzo.',
    'Le rafraîchissement des conversations a échoué.': 'Imeshindikana kuonyesha upya mazungumzo.',
    'Non défini': 'Haijawekwa',
    'Notes et sujets': 'Vidokezo na mada',
    'Télécharger depuis le site': 'Pakua kutoka kwenye tovuti',

    // ── wmb:// reference modal ──
    'Référence introuvable': 'Rejeo halijapatikana',
    Références: 'Marejeo',
    'Chargement de la référence…': 'Inapakia rejeo…',
    'Paragraphe {{n}}': 'Aya {{n}}',
    Sermon: 'Mahubiri',
    'Document personnalisé': 'Hati maalum',
};

export default sw;
