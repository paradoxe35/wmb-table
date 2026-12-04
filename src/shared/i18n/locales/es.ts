const es: Record<string, string> = {
    // ── Sidebar menu ──
    Historique: 'Historial',
    Recherche: 'Búsqueda',
    Sujets: 'Temas',
    Notes: 'Notas',
    Soulignages: 'Subrayados',
    'Aucun soulignage': 'Sin subrayados',
    'Supprimer ce soulignage ?': '¿Eliminar este subrayado?',
    'Soulignage supprimé': 'Subrayado eliminado',
    'Erreur lors du chargement des soulignages': 'Error al cargar los subrayados',
    'Charger plus': 'Cargar más',
    Paramètres: 'Configuración',

    // ── Viewer menu ──
    Outils: 'Herramientas',
    Lecture: 'Lectura',

    // ── Sidebar documents ──
    Prédications: 'Predicaciones',
    Bible: 'Biblia',
    'Aucun document ajouté': 'Ningún documento añadido',
    'Choisir un document': 'Elegir un documento',
    'Choisir une date': 'Elegir una fecha',
    'Mes documents': 'Mis documentos',
    Gérer: 'Gestionar',
    Alphabet: 'Alfabeto',
    Année: 'Año',
    Années: 'Años',
    'A-Z': 'A-Z',
    'Formats pris en charge : PDF, TXT, MD, DOCX, EPUB.':
        'Formatos compatibles: PDF, TXT, MD, DOCX, EPUB.',
    'Importer un document': 'Importar un documento',
    'Document importé dans la note': 'Documento importado en la nota',
    'Cette note contient déjà du contenu.': 'Esta nota ya contiene contenido.',
    'Note introuvable.': 'Nota no encontrada.',
    "Erreur lors de l'import du document.": 'Error al importar el documento.',
    'Format de document non pris en charge.': 'Formato de documento no compatible.',
    'Le fichier est trop volumineux.': 'El archivo es demasiado grande.',

    // ── Settings index ──
    Général: 'General',
    'Vue document': 'Vista del documento',
    Langues: 'Idiomas',
    'Lecture audio': 'Texto a voz',
    Sauvegarde: 'Copia de seguridad',
    'Mise à jour': 'Actualización',
    'Gérez les préférences de votre application.': 'Gestione las preferencias de su aplicación.',
    Assistant: 'Asistente',
    'Assistant IA': 'Asistente IA',
    'Clé API': 'Clave API',
    'URL de base': 'URL base',
    Modèle: 'Modelo',
    Identifiant: 'Identificador',
    'Nom affiché': 'Nombre visible',
    Optionnel: 'Opcional',
    'Modèle par défaut': 'Modelo predeterminado',
    'URL par défaut': 'URL predeterminada',
    Recommandé: 'Recomendado',
    Installé: 'Instalado',
    Nouveau: 'Nuevo',

    // ── AI settings ──
    'Choisissez le service à utiliser pour le chat IA.':
        'Elija el servicio a usar para el chat de IA.',
    'Choisir un fournisseur': 'Elegir un proveedor',
    "Choisissez un fournisseur pour utiliser l'assistant.":
        'Elija un proveedor para usar el asistente.',
    'Ajoutez une clé API pour utiliser ce fournisseur.':
        'Añada una clave API para usar este proveedor.',
    "Les paramètres de l'assistant n'ont pas pu être enregistrés.":
        'No se pudo guardar la configuración del asistente.',
    Personnalisé: 'Personalizado',
    'Comportement des langues': 'Comportamiento de idiomas',
    "L'assistant suit la langue active, sauf si vous demandez explicitement une autre langue.":
        'El asistente sigue el idioma activo, salvo que pida explícitamente otro idioma.',
    'Suivre la langue active': 'Seguir el idioma activo',
    'Changer uniquement sur demande': 'Cambiar solo a petición',
    "Utilisez l'identifiant exact du modèle fourni par ce service.":
        'Use el identificador exacto del modelo proporcionado por este servicio.',

    // ── MCP server ──
    'Serveur MCP': 'Servidor MCP',
    'Permet à votre propre application d’IA (Claude Desktop, Codex…) d’utiliser votre bibliothèque Wmb Table.':
        'Permite que su propia aplicación de IA (Claude Desktop, Codex…) use su biblioteca de Wmb Table.',
    'Autoriser les modifications (notes et sujets)': 'Permitir cambios (notas y temas)',
    'Votre application d’IA peut créer et modifier vos notes et vos sujets.':
        'Su aplicación de IA puede crear y modificar sus notas y sus temas.',
    'Votre application d’IA peut seulement lire votre bibliothèque.':
        'Su aplicación de IA solo puede leer su biblioteca.',
    'Adresse du serveur': 'Dirección del servidor',
    'Le port habituel {{defaultPort}} était occupé : Wmb Table utilise le port {{port}}.':
        'El puerto habitual {{defaultPort}} estaba ocupado: Wmb Table usa el puerto {{port}}.',
    'Ajoutez ces lignes au fichier ~/.codex/config.toml.':
        'Añada estas líneas al archivo ~/.codex/config.toml.',
    'Ajoutez ceci au fichier claude_desktop_config.json (Paramètres, Développeur, Modifier la configuration), puis redémarrez Claude Desktop. Node.js doit être installé.':
        'Añada esto al archivo claude_desktop_config.json (Configuración, Desarrollador, Editar configuración) y reinicie Claude Desktop. Node.js debe estar instalado.',
    'Copier {{label}}': 'Copiar {{label}}',
    Copié: 'Copiado',
    'Le serveur MCP n’a pas pu démarrer : les ports {{firstPort}} à {{lastPort}} sont déjà utilisés. Fermez l’application qui les occupe, puis réactivez le serveur.':
        'El servidor MCP no pudo iniciarse: los puertos {{firstPort}} a {{lastPort}} ya están en uso. Cierre la aplicación que los usa y vuelva a activar el servidor.',
    'Le serveur MCP n’a pas pu démarrer. Réessayez ou redémarrez Wmb Table.':
        'El servidor MCP no pudo iniciarse. Inténtelo de nuevo o reinicie Wmb Table.',
    'Le réglage du serveur MCP n’a pas pu être enregistré.':
        'No se pudo guardar el ajuste del servidor MCP.',
    Commande: 'Comando',
    '{{method}} (recommandé)': '{{method}} (recomendado)',
    'Autre méthode : {{method}}': 'Otra forma: {{method}}',
    'Wmb Table doit être ouvert.': 'Wmb Table debe estar abierto.',
    'Fonctionne même quand Wmb Table est fermé.': 'Funciona incluso con Wmb Table cerrado.',
    'Autre application': 'Otra aplicación',
    'Le fichier de configuration de Claude Desktop n’est pas un JSON valide : Wmb Table ne l’a pas modifié. Corrigez-le, ou ajoutez la configuration ci-dessous à la main.':
        'El archivo de configuración de Claude Desktop no es un JSON válido: Wmb Table no lo modificó. Corríjalo o añada a mano la configuración de abajo.',
    'Wmb Table n’a pas le droit de modifier le fichier de configuration de Claude Desktop. Ajoutez la configuration ci-dessous à la main.':
        'Wmb Table no tiene permiso para modificar el archivo de configuración de Claude Desktop. Añada a mano la configuración de abajo.',
    'Le fichier de configuration de Claude Desktop n’a pas pu être lu ou enregistré. Ajoutez la configuration ci-dessous à la main.':
        'No se pudo leer ni guardar el archivo de configuración de Claude Desktop. Añada a mano la configuración de abajo.',
    'Claude Desktop n’est pas installé sur cet ordinateur.':
        'Claude Desktop no está instalado en este ordenador.',
    'Télécharger Claude Desktop': 'Descargar Claude Desktop',
    'Après l’installation, revenez ici pour le configurer automatiquement, ou copiez la configuration ci-dessous.':
        'Después de instalarlo, vuelva aquí para configurarlo automáticamente, o copie la configuración de abajo.',
    'Déjà configuré': 'Ya configurado',
    'Wmb Table a été ajouté à Claude Desktop. Redémarrez Claude Desktop pour l’utiliser.':
        'Wmb Table se añadió a Claude Desktop. Reinicie Claude Desktop para usarlo.',
    'Configurer automatiquement': 'Configurar automáticamente',
    'La configuration enregistrée dans Claude Desktop ne correspond plus à cette copie de Wmb Table.':
        'La configuración guardada en Claude Desktop ya no corresponde a esta copia de Wmb Table.',
    'Ajoute Wmb Table au fichier de configuration de Claude Desktop, après en avoir fait une copie de sauvegarde. Les autres serveurs restent inchangés.':
        'Añade Wmb Table al archivo de configuración de Claude Desktop, después de hacer una copia de seguridad. Los demás servidores no cambian.',
    'Ajoutez un serveur MCP « Streamable HTTP » avec cette adresse.':
        'Agregue un servidor MCP «Streamable HTTP» con esta dirección.',
    'Ou laissez votre application lancer Wmb Table avec cette commande (stdio).':
        'O deje que su aplicación inicie Wmb Table con este comando (stdio).',
    'Serveur HTTP sans fenêtre': 'Servidor HTTP sin ventana',
    Avancé: 'Avanzado',
    'Ajoutez ceci au fichier claude_desktop_config.json (Paramètres, Développeur, Modifier la configuration), puis redémarrez Claude Desktop.':
        'Agregue esto al archivo claude_desktop_config.json (Configuración, Desarrollador, Editar configuración) y reinicie Claude Desktop.',
    Configuration: 'Configuración',
    'Commande de développement : cette copie de Wmb Table n’est pas installée.':
        'Comando de desarrollo: esta copia de Wmb Table no está instalada.',
    'Lancez cette commande dans un terminal et laissez-le ouvert ; Ctrl+C arrête le serveur. Fermez d’abord Wmb Table s’il est ouvert : il utilise déjà ce port.':
        'Ejecute este comando en una terminal y déjela abierta; Ctrl+C detiene el servidor. Cierre primero Wmb Table si está abierto: ya usa este puerto.',
    'Le serveur MCP est désactivé. Activez « Serveur MCP » dans Wmb Table → Paramètres → Assistant.':
        'El servidor MCP está desactivado. Active «Servidor MCP» en Wmb Table → Configuración → Asistente.',
    'La langue « {{language}} » n’est pas installée dans Wmb Table. Installées : {{installed}}.':
        'El idioma «{{language}}» no está instalado en Wmb Table. Instalados: {{installed}}.',
    'Serveur MCP de Wmb Table : {{url}}': 'Servidor MCP de Wmb Table: {{url}}',
    'Le port {{port}} est déjà utilisé (Wmb Table sert peut-être déjà cette adresse).':
        'El puerto {{port}} ya está en uso (puede que Wmb Table ya sirva esta dirección).',
    'Les ports {{firstPort}} à {{lastPort}} sont déjà utilisés.':
        'Los puertos {{firstPort}} a {{lastPort}} ya están en uso.',

    // ── AI provider descriptions ──
    'Fonctionne sans connexion internet, directement sur votre ordinateur.':
        'Funciona sin conexión a internet, directamente en su ordenador.',
    'Accédez à plusieurs modèles avec une seule clé API.':
        'Acceda a varios modelos con una sola clave API.',
    'ChatGPT et autres modèles OpenAI.': 'ChatGPT y otros modelos de OpenAI.',
    'Les modèles Gemini de Google.': 'Los modelos Gemini de Google.',
    "Les modèles Claude d'Anthropic.": 'Los modelos Claude de Anthropic.',
    'Utilisez Ollama via son API compatible OpenAI, en local ou avec une URL cloud.':
        'Use Ollama mediante su API compatible con OpenAI, localmente o con una URL cloud.',

    // ── AI custom providers ──
    'Ajouter un fournisseur': 'Añadir un proveedor',
    'Compatible avec l’API OpenAI.': 'Compatible con la API de OpenAI.',
    'Supprimer ce fournisseur ?': '¿Eliminar este proveedor?',
    'Un fournisseur avec ce nom existe déjà.': 'Ya existe un proveedor con este nombre.',
    "L'URL de base est requise.": 'La URL base es obligatoria.',
    "L'URL doit commencer par http:// ou https://.": 'La URL debe empezar por http:// o https://.',
    "Cette URL n'est pas valide.": 'Esta URL no es válida.',
    'Supprimer le fournisseur {{name}}': 'Eliminar el proveedor {{name}}',
    'ex: Mon Service IA': 'ej.: Mi Servicio IA',
    'ex: gpt-4o-mini': 'ej.: gpt-4o-mini',
    'Taille du contexte (tokens)': 'Tamaño del contexto (tokens)',

    // ── AI provider test ──
    'Tester la connexion': 'Probar conexión',
    Connecté: 'Conectado',
    Échec: 'Error',
    'La connexion a échoué.': 'La conexión ha fallado.',
    'La clé API a été refusée. Vérifiez-la puis réessayez.':
        'La clave API fue rechazada. Revísela e inténtelo de nuevo.',
    "Le modèle ou l'adresse est introuvable. Vérifiez le modèle et l'URL de base.":
        'No se encontró el modelo o la dirección. Revise el modelo y la URL base.',
    "Impossible de joindre le serveur. Vérifiez l'URL de base et votre connexion.":
        'No se puede contactar con el servidor. Revise la URL base y su conexión.',
    'La clé API est manquante pour ce fournisseur.': 'Falta la clave API para este proveedor.',
    'Fournisseur IA inconnu.': 'Proveedor IA desconocido.',
    'Validation du fournisseur impossible.': 'No se pudo validar el proveedor.',
    'La synthèse du navigateur est gérée dans le processus renderer.':
        'La síntesis del navegador se gestiona en el proceso renderer.',
    'La prévisualisation du navigateur est gérée dans le processus renderer.':
        'La vista previa del navegador se gestiona en el proceso renderer.',
    'Fournisseur TTS inconnu.': 'Proveedor TTS desconocido.',
    'Fournisseur TTS introuvable.': 'Proveedor TTS no encontrado.',
    'Ce fournisseur ne prend pas en charge le téléchargement de modèles.':
        'Este proveedor no admite la descarga de modelos.',
    'Ce fournisseur ne prend pas en charge la suppression de modèles.':
        'Este proveedor no admite la eliminación de modelos.',
    'Ce fournisseur ne prend pas en charge le clonage de voix.':
        'Este proveedor no admite la clonación de voces.',
    'Voix de référence introuvable.': 'Voz de referencia no encontrada.',
    "La clé API OpenAI n'est pas configurée.": 'La clave API de OpenAI no está configurada.',
    "La clé API ElevenLabs n'est pas configurée.":
        'La clave API de ElevenLabs no está configurada.',
    "La clé API Cartesia n'est pas configurée.": 'La clave API de Cartesia no está configurada.',
    "Aucune voix Cartesia n'est sélectionnée.": 'No hay ninguna voz de Cartesia seleccionada.',
    'La langue est requise pour cloner une voix Cartesia.':
        'El idioma es obligatorio para clonar una voz de Cartesia.',
    'Le nom du modèle est requis pour le téléchargement Sherpa.':
        'Se requiere un nombre de modelo para la descarga de Sherpa.',
    'Modèle Sherpa inconnu.': 'Modelo Sherpa desconocido.',
    'Cette voix ne peut pas être lue sur cet ordinateur.':
        'Esta voz no se puede reproducir en este ordenador.',

    // ── AI errors ──
    'Aucun fournisseur IA configuré. Sélectionnez un fournisseur dans les paramètres.':
        'Ningún proveedor IA configurado. Seleccione un proveedor en la configuración.',
    'Aucun modèle configuré pour ce fournisseur. Définissez un modèle dans les paramètres.':
        'Ningún modelo configurado para este proveedor. Defina un modelo en la configuración.',

    // ── AI chat ──
    "Posez une question sur un sujet d'étude : l'assistant développe le thème, rapproche ce que disent les prédications et les Écritures, et vous donne les références pour vérifier par vous-même.":
        'Haga una pregunta sobre un tema de estudio: el asistente desarrolla el tema, relaciona lo que dicen las predicaciones y las Escrituras, y le da las referencias para que lo compruebe usted mismo.',
    "Pour l'utiliser, choisissez un service d'IA — par exemple OpenAI, Claude, Gemini, OpenRouter, ou Ollama sur votre ordinateur — et ajoutez votre clé API si le service en demande une.":
        'Para usarlo, elija un servicio de IA (por ejemplo OpenAI, Claude, Gemini, OpenRouter u Ollama en su ordenador) y añada su clave API si el servicio la pide.',
    "Configurer l'assistant": 'Configurar el asistente',
    'Voir le guide': 'Ver la guía',
    'Le saviez-vous ? <u>{{feature}}</u> peut vous aider à explorer un sujet et comprendre plus vite ce que vous cherchez.':
        '¿Sabía que <u>{{feature}}</u> puede ayudarle a explorar un tema y comprender más rápido lo que está buscando?',
    'Configurez <u>{{feature}}</u> pour poser vos questions, approfondir un thème, comparer plusieurs prédications, retrouver des passages bibliques et obtenir des réponses claires sans tout parcourir manuellement.':
        'Configure <u>{{feature}}</u> para hacer preguntas, profundizar en un tema, comparar varias predicaciones, encontrar pasajes bíblicos y obtener respuestas claras sin tener que recorrerlo todo manualmente.',
    "Ouvrir les réglages de l'assistant": 'Abrir ajustes del asistente',
    'Le saviez-vous ? <u>{{feature}}</u> peut lire vos documents.':
        '¿Sabía que <u>{{feature}}</u> puede leer sus documentos?',
    'Choisissez une voix pour <u>{{feature}}</u>, puis lancez la lecture directement depuis vos documents.':
        'Elija una voz para <u>{{feature}}</u> y luego inicie la lectura directamente desde sus documentos.',
    'Ouvrir les réglages audio': 'Abrir ajustes de audio',
    'Le saviez-vous ? <u>{{feature}}</u> peut protéger vos données.':
        '¿Sabía que <u>{{feature}}</u> puede proteger sus datos?',
    'Connectez Google Drive pour que <u>{{feature}}</u> garde vos notes, sujets et réglages synchronisés.':
        'Conecte Google Drive para que <u>{{feature}}</u> mantenga sincronizados sus notas, temas y ajustes.',
    'Ouvrir les réglages de sauvegarde': 'Abrir ajustes de copia de seguridad',
    'Posez votre question...': 'Haga su pregunta...',
    'Posez votre question... ({{shortcut}} pour une nouvelle ligne)':
        'Haga su pregunta... ({{shortcut}} para una nueva línea)',
    'Essayez une question pour commencer': 'Pruebe una pregunta para empezar',
    'Suggère-moi un thème à étudier.': 'Sugiérame un tema para estudiar.',
    'Aide-moi à formuler une question de recherche.':
        'Ayúdeme a formular una pregunta de investigación.',
    'Trouve-moi quelques références utiles sur un sujet.':
        'Encuéntreme algunas referencias útiles sobre un tema.',
    'Compare plusieurs références sur un même sujet.':
        'Compare varias referencias sobre un mismo tema.',
    Envoyer: 'Enviar',
    Arrêter: 'Detener',
    '{{count}} message en attente': '{{count}} mensaje pendiente',
    '{{count}} messages en attente': '{{count}} mensajes pendientes',
    'Ils seront envoyés dès que cette réponse se termine.':
        'Se enviarán en cuanto termine esta respuesta.',
    "En attente d'envoi.": 'Pendientes de envío.',
    "Ajoutez un message à la file d'attente...": 'Añada un mensaje a la cola...',
    "Ajoutez un message à la file d'attente... ({{shortcut}} pour une nouvelle ligne)":
        'Añada un mensaje a la cola... ({{shortcut}} para una nueva línea)',
    "Ajouter à la file d'attente": 'Añadir a la cola',
    'Retirer de la file': 'Quitar de la cola',
    'Maj+Entrée': 'Mayús+Intro',
    Conversations: 'Conversaciones',
    'Nouvelle conversation': 'Nueva conversación',
    'Conversation renommée': 'Conversación renombrada',
    'Aucune conversation': 'Sin conversaciones',
    'Aucun sujet': 'Sin temas',
    'Sélectionner ou saisir un modèle': 'Seleccionar o escribir un modelo',
    "Ce modèle est trop limité pour l'assistant. Choisissez-en un autre dans les paramètres.":
        'Este modelo es demasiado limitado para el asistente. Elija otro en la configuración.',
    "Ce modèle est trop limité pour l'assistant. Choisissez-en un autre pour pouvoir l'utiliser.":
        'Este modelo es demasiado limitado para el asistente. Elija otro para poder usarlo.',
    'Voir le raisonnement': 'Ver razonamiento',
    'Masquer le raisonnement': 'Ocultar razonamiento',
    'Actions de la conversation': 'Acciones de la conversación',
    '{{count}} dernières lignes': 'últimas {{count}} líneas',
    '+{{count}} autre': '+{{count}} otro',
    '+{{count}} autres': '+{{count}} otros',
    Conversation: 'Conversación',
    'Nom de la conversation': 'Nombre de la conversación',
    maintenant: 'ahora',
    '{{count}}min': '{{count}}min',
    '{{count}}h': '{{count}}h',
    '{{count}}j': '{{count}}d',
    '{{count}}sem': '{{count}}sem',
    '{{count}}mois': '{{count}}mes',
    '{{count}}a': '{{count}}a',
    'Cette conversation est vide.': 'Esta conversación está vacía.',
    Vous: 'Tú',
    'Créé le': 'Creado el',
    'Mis à jour le': 'Actualizado el',
    'Exporté le': 'Exportado el',
    'Réponse sans texte': 'Respuesta sin texto',
    'Réponse coupée : elle a atteint la longueur maximale que ce modèle peut écrire.':
        'Respuesta cortada: alcanzó la longitud máxima que este modelo puede escribir.',
    "Le modèle n'a pas répondu à temps. Réessayez, ou choisissez un modèle plus rapide dans les paramètres.":
        'El modelo no respondió a tiempo. Inténtelo de nuevo o elija un modelo más rápido en los ajustes.',
    'Aller en bas': 'Ir abajo',
    'Une génération est en cours.': 'Hay una generación en curso.',
    Réessayer: 'Reintentar',
    'Conversation introuvable.': 'Conversación no encontrada.',
    'Supprimer cette conversation ?': '¿Eliminar esta conversación?',
    'Supprimer toutes les conversations ?': '¿Eliminar todas las conversaciones?',
    "Vider l'historique": 'Vaciar historial',
    "Recherche incomplète : la limite d'étapes a été atteinte.":
        'Búsqueda incompleta: se alcanzó el límite de pasos.',
    'Arrêté par vous.': 'Detenido por ti.',
    "Le modèle n'a renvoyé aucun texte.": 'El modelo no devolvió ningún texto.',
    "L'assistant n'est pas encore configuré.": 'El asistente aún no está configurado.',
    'Clé API refusée. Vérifiez-la dans les paramètres.':
        'Clave API rechazada. Revísala en los ajustes.',
    'Modèle introuvable chez ce fournisseur. Choisissez-en un autre.':
        'Modelo no encontrado en este proveedor. Elige otro.',
    'Trop de demandes pour le moment. Patientez un peu, puis réessayez.':
        'Demasiadas solicitudes por ahora. Espera un poco y vuelve a intentarlo.',
    'Quota ou crédit épuisé chez le fournisseur.': 'Cuota o crédito agotado en el proveedor.',
    'La conversation est trop longue pour ce modèle. Commencez une nouvelle conversation.':
        'La conversación es demasiado larga para este modelo. Empieza una nueva conversación.',
    'Le serveur du service IA est indisponible pour le moment.':
        'El servidor del servicio de IA no está disponible por el momento.',
    'Connexion perdue avec le service IA. Vérifiez votre réseau.':
        'Se perdió la conexión con el servicio de IA. Revisa tu red.',
    "Le service IA n'a pas répondu à temps.": 'El servicio de IA no respondió a tiempo.',
    'Le service IA a refusé la demande.': 'El servicio de IA rechazó la solicitud.',
    'Une erreur est survenue.': 'Se produjo un error.',
    'Poursuivre la recherche': 'Continuar la búsqueda',
    'Ouvrir les paramètres IA': 'Abrir los ajustes de IA',
    "Continue ta réponse là où elle s'est arrêtée.": 'Continúa tu respuesta donde se detuvo.',
    'Poursuis tes recherches, puis complète ta réponse.':
        'Continúa tu búsqueda y luego completa tu respuesta.',
    'Réponse en cours': 'Respuesta en curso',
    Renvoyer: 'Reenviar',
    'La suppression de la conversation a échoué.': 'No se pudo eliminar la conversación.',
    "La suppression de l'historique a échoué.": 'No se pudo eliminar el historial.',
    'La relance de la réponse a échoué.': 'No se pudo reintentar la respuesta.',
    'La relance est disponible uniquement pour le dernier message utilisateur.':
        'Solo se puede reintentar el último mensaje del usuario.',

    // ── AI tool results ──
    'Recherche de sermons': 'Búsqueda de predicaciones',
    'Lecture du sermon': 'Lectura de predicación',
    'Recherche dans le contenu': 'Búsqueda en el contenido',
    'Versions de la Bible': 'Versiones de la Biblia',
    'Passage biblique': 'Pasaje bíblico',
    'Liste des sujets': 'Lista de temas',
    'Création de sujet': 'Creación de tema',
    'Ajout au sujet': 'Añadido al tema',
    'Liste des notes': 'Lista de notas',
    'Lecture de la note': 'Lectura de nota',
    'Création de note': 'Creación de nota',
    'Mise à jour de la note': 'Actualización de nota',
    'Ajout à la note': 'Añadido a la nota',
    'Rechercher dans la note': 'Buscar en la nota',
    'Rechercher dans la note…': 'Buscar en la nota…',
    'Remplacer par…': 'Reemplazar con…',
    'Tout remplacer': 'Reemplazar todo',
    'Respecter la casse': 'Distinguir mayúsculas',
    'Résultat précédent': 'Resultado anterior',
    'Résultat suivant': 'Resultado siguiente',
    'Aucun résultat': 'Sin resultados',
    'Lecture du sujet': 'Lectura del tema',
    'Retrait du sujet': 'Eliminado del tema',
    'Modification de la note': 'Modificación de la nota',
    'Recherche dans les documents': 'Búsqueda en documentos',
    'Recherche biblique': 'Búsqueda bíblica',
    'Recherche approfondie': 'Investigación profunda',
    'Recherche incomplète': 'Búsqueda incompleta',
    'Langues disponibles': 'Idiomas disponibles',
    'Documents personnalisés': 'Documentos personalizados',
    'Lecture du document': 'Lectura del documento',

    // ── AI books ──
    'Liste des livres': 'Lista de libros',
    'Chapitres du livre': 'Capítulos del libro',
    'Recherche dans les livres': 'Búsqueda en los libros',
    'Lecture du livre': 'Lectura del libro',
    'Téléchargez le texte de ce livre depuis l’onglet Livres pour le lire.':
        'Descargue el texto de este libro desde la pestaña Libros para leerlo.',

    // ── General tab ──
    'Langue active': 'Idioma activo',
    'Langue de la bibliothèque': 'Idioma de la biblioteca',
    Bibliothèque: 'Biblioteca',
    'Langues installées': 'Idiomas instalados',
    "Documentation d'utilisation": 'Documentación de uso',
    "Impossible d'ouvrir la documentation": 'No se puede abrir la documentación',
    Actif: 'Activo',
    'En pause': 'En pausa',
    'Non connecté': 'No conectado',
    'À jour': 'Actualizado',
    Ouvrir: 'Abrir',

    // ── Library tab ──
    'Changer la langue': 'Cambiar idioma',
    'Gérer la bibliothèque': 'Gestionar biblioteca',
    'Aucune langue installée': 'Ningún idioma instalado',
    'Bibliothèque vide': 'Biblioteca vacía',

    // ── TTS tab ──
    'Fournisseur actif': 'Proveedor activo',
    'Le service qui lira le texte à voix haute.': 'El servicio que leerá el texto en voz alta.',
    'Changer la voix automatiquement': 'Cambiar la voz automáticamente',
    'Choisir automatiquement une voix adaptée à la langue du document.':
        'Elegir automáticamente una voz adaptada al idioma del documento.',
    'Mode de surlignage': 'Modo de resaltado',
    'Choisissez comment le texte est mis en évidence pendant la lecture.':
        'Elija cómo se resalta el texto durante la lectura.',
    Phrase: 'Frase',
    Paragraphe: 'Párrafo',
    'Vitesse de lecture: {{rate}}x': 'Velocidad de lectura: {{rate}}x',
    'Pause entre les segments: {{gap}}s': 'Pausa entre segmentos: {{gap}}s',
    'Durée de la pause entre chaque phrase ou paragraphe lu.':
        'Duración de la pausa entre cada frase o párrafo leído.',
    'Cache audio': 'Caché de audio',
    'Les lectures passées sont conservées pour une relecture plus rapide.':
        'Las lecturas anteriores se conservan para una reproducción más rápida.',
    Utilisé: 'Usado',
    Limite: 'Límite',
    Vider: 'Vaciar',
    'Cache audio vidé': 'Caché de audio vaciado',
    'Vider le cache audio ?': '¿Vaciar el caché de audio?',
    'Toutes les lectures en mémoire seront supprimées.':
        'Todas las lecturas en memoria serán eliminadas.',
    'Taille maximale du cache': 'Tamaño máximo del caché',

    // ── TTS enhanced reading ──
    'Lecture améliorée': 'Lectura mejorada',
    "Lire l'introduction": 'Leer la introducción',
    'Annonce le titre, la date et le lieu avant de commencer la lecture.':
        'Anuncia el título, la fecha y el lugar antes de comenzar la lectura.',
    'Annoncer les numéros': 'Anunciar números',
    'Annonce le numéro du verset ou du paragraphe avant de le lire.':
        'Anuncia el número del versículo o párrafo antes de leerlo.',
    'Lire tout le livre (Bible)': 'Leer el libro completo (Biblia)',
    'Continue automatiquement au chapitre suivant après avoir terminé.':
        'Continúa automáticamente al siguiente capítulo al terminar.',
    'Défiler automatiquement': 'Desplazamiento automático',
    'Fait défiler la page pour toujours voir le texte en cours de lecture.':
        'Desplaza la página para mantener siempre visible el texto que se está leyendo.',

    // ── TTS shared ──
    'Voix du système': 'Voces del sistema',
    'Sherpa-ONNX TTS': 'Sherpa-ONNX TTS',
    'Kokoro TTS': 'Kokoro TTS',
    'ElevenLabs TTS': 'ElevenLabs TTS',
    'OpenAI TTS': 'OpenAI TTS',
    'Edge TTS (Microsoft)': 'Edge TTS (Microsoft)',
    'Gratuit, fonctionne sans connexion internet. Utilise les voix déjà installées sur votre ordinateur.':
        'Gratis, funciona sin conexión a internet. Usa las voces instaladas en su ordenador.',
    'Gratuit, fonctionne sans connexion internet. Supporte de nombreuses langues et voix. Nécessite un premier téléchargement.':
        'Gratis, funciona sin conexión. Soporta muchos idiomas y voces. Requiere una descarga inicial.',
    'Gratuit, fonctionne sans connexion internet. Bonne qualité, nécessite un premier téléchargement.':
        'Gratis, funciona sin conexión. Buena calidad, requiere una descarga inicial.',
    'Excellente qualité. Permet de cloner votre voix. Nécessite un compte et une connexion internet.':
        'Excelente calidad. Permite clonar su voz. Requiere una cuenta y conexión a internet.',
    'Excellente qualité, nombreuses langues disponibles. Nécessite un compte et une connexion internet.':
        'Excelente calidad, muchos idiomas disponibles. Requiere una cuenta y conexión a internet.',
    'Gratuit, bonne qualité, nombreuses langues. Nécessite une connexion internet. Aucun compte requis.':
        'Gratis, buena calidad, muchos idiomas. Requiere conexión a internet. No se necesita cuenta.',
    Gratuit: 'Gratis',
    Local: 'Local',
    Internet: 'Internet',
    o: 'B',
    Ko: 'KB',
    Mo: 'MB',
    Go: 'GB',

    // ── TTS provider browser ──
    Voix: 'Voz',
    Volume: 'Volumen',
    Version: 'Versión',
    'Tester la voix': 'Probar la voz',
    'Les voix disponibles dépendent de celles installées sur votre ordinateur.':
        'Las voces disponibles dependen de las instaladas en su ordenador.',
    'Voix par défaut du système': 'Voz predeterminada del sistema',
    'Automatique : {{voice}}': 'Automática: {{voice}}',
    'Voix principales': 'Voces principales',
    Variantes: 'Variantes',
    'Hauteur: {{value}}': 'Tono: {{value}}',
    'Ajuste la tonalité de la voix.': 'Ajusta el tono de la voz.',
    'Volume: {{value}}%': 'Volumen: {{value}}%',

    // ── TTS provider Kokoro ──
    'À télécharger une seule fois. Environ 160 Mo.':
        'Descargar una sola vez. Aproximadamente 160 MB.',
    'Télécharger le modèle': 'Descargar modelo',
    'Toutes les voix sont disponibles. La voix par défaut correspond à la langue active.':
        'Todas las voces están disponibles. La voz predeterminada corresponde al idioma activo.',
    'Modèle Kokoro téléchargé': 'Modelo Kokoro descargado',
    'Erreur: {{error}}': 'Error: {{error}}',
    'Erreur lors de la prévisualisation de la voix': 'Error al probar la voz',
    "Impossible d'enregistrer les paramètres de Lecture audio.":
        'No se pudieron guardar los ajustes de texto a voz.',

    // ── TTS provider Sherpa ──
    'Voix disponible — {{lang}}': 'Voz disponible — {{lang}}',
    'Téléchargez une voix pour la langue active du document.':
        'Descargue una voz para el idioma activo del documento.',
    'Télécharger « {{name}} »': 'Descargar "{{name}}"',
    'Voix active': 'Voz activa',
    'Voix installées ({{count}})': 'Voces instaladas ({{count}})',
    'Ajouter une autre langue': 'Añadir otro idioma',
    'Recherchez une langue ou un nom de voix.': 'Busque un idioma o nombre de voz.',
    'Ex: arabe, portugais, swahili…': 'Ej: árabe, portugués, suajili…',
    'Voix installée': 'Voz instalada',
    'Voix {{number}}': 'Voz {{number}}',
    '{{count}} voix dans ce pack': '{{count}} voces en este paquete',
    'Choisir une voix': 'Elegir una voz',
    'Voix supprimée': 'Voz eliminada',
    Télécharger: 'Descargar',
    Téléchargement: 'Descargando',
    Extraction: 'Extrayendo',
    Finalisation: 'Finalizando',
    'Aucune voix disponible pour la langue active. Utilisez la recherche ci-dessus pour trouver une voix dans une autre langue.':
        'No hay voces disponibles para el idioma activo. Use la búsqueda anterior para encontrar una voz en otro idioma.',

    // quality tags
    'Haute qualité': 'Alta calidad',
    'Qualité moyenne': 'Calidad media',
    'Qualité légère': 'Calidad ligera',
    'Qualité minimale': 'Calidad mínima',
    Multilingue: 'Multilingüe',

    // ── TTS provider ElevenLabs ──
    'Clé API ElevenLabs': 'Clave API ElevenLabs',
    'Votre clé secrète ElevenLabs. Elle est stockée en toute sécurité sur votre ordinateur.':
        'Su clave secreta de ElevenLabs. Se almacena de forma segura en su ordenador.',
    'Les voix marquées « cloné » sont vos voix personnalisées.':
        'Las voces marcadas como "clonadas" son sus voces personalizadas.',
    'Le choix par défaut convient pour la plupart des usages.':
        'La opción predeterminada es adecuada para la mayoría de usos.',
    'Paramètres avancés': 'Configuración avanzada',
    'Voix clonées': 'Voces clonadas',
    'Vos voix personnalisées.': 'Sus voces personalizadas.',
    'Cloner une voix': 'Clonar una voz',
    'Enregistrez un audio WAV ou MP3 de 10 à 60 secondes pour créer votre propre voix.':
        'Grabe un audio WAV o MP3 de 10 a 60 segundos para crear su propia voz.',
    'Nom de la voix (ex: MaVoix)': 'Nombre de la voz (ej: MiVoz)',
    'Choisir un fichier audio': 'Elegir un archivo de audio',
    Cloner: 'Clonar',
    'Voix clonée avec succès': 'Voz clonada con éxito',
    'Voix clonée supprimée': 'Voz clonada eliminada',
    'Voix de référence': 'Voces de referencia',
    'Voix intégrées pour le clonage vocal. Clonez-les pour les utiliser.':
        'Voces integradas para la clonación vocal. Clónalas para usarlas.',
    Cloné: 'Clonado',
    'Erreur lors de la lecture': 'Error de reproducción',

    // ── TTS provider Edge ──
    'Sélectionnez une voix parmi les centaines disponibles, classées par langue.':
        'Seleccione una voz entre las cientos disponibles, organizadas por idioma.',

    // ── TTS provider OpenAI ──
    'Clé API OpenAI': 'Clave API OpenAI',
    'Votre clé secrète OpenAI. Elle est stockée en toute sécurité sur votre ordinateur.':
        'Su clave secreta de OpenAI. Se almacena de forma segura en su ordenador.',
    'Le choix par défaut offre la meilleure qualité.':
        'La opción predeterminada ofrece la mejor calidad.',
    'Marin et Cedar sont recommandées pour la meilleure qualité.':
        'Marin y Cedar son recomendadas para la mejor calidad.',

    // ── TTS provider Cartesia ──
    'Cartesia TTS': 'Cartesia TTS',
    'Clé API Cartesia': 'Clave API Cartesia',
    'Votre clé secrète Cartesia. Elle est stockée en toute sécurité sur votre ordinateur.':
        'Su clave secreta de Cartesia. Se almacena de forma segura en su ordenador.',
    'Langue de la voix': 'Idioma de la voz',
    "Sélectionnez la langue dans laquelle la voix clonée s'exprimera.":
        'Seleccione el idioma en el que la voz clonada hablará.',
    'Sélectionnez une voix': 'Seleccione una voz',
    'Obtenir une clé API': 'Obtener clave API',

    // ── TTS controls ──
    'Pause lecture': 'Pausar lectura',
    'Reprendre la lecture': 'Reanudar lectura',
    'Démarrer la lecture': 'Iniciar lectura',
    'Lire à voix haute': 'Leer en voz alta',
    'Revenir au début': 'Volver al inicio',
    'Pause voix': 'Pausar voz',
    'Reprendre la voix': 'Reanudar voz',
    'Lecture audio indisponible': 'Audio no disponible',
    'Zoom arrière': 'Alejar',
    'Zoom avant': 'Acercar',
    "Lire à partir d'ici": 'Leer desde aquí',
    'Aucune voix disponible pour cette langue.': 'No hay voz disponible para este idioma.',

    // ── TTS compatibility messages ──
    "Ce fournisseur n'est pas configuré. Ajoutez une clé API dans les paramètres de Lecture audio.":
        'Este proveedor no está configurado. Añada una clave API en los ajustes de Lectura en voz alta.',
    "Le modèle vocal n'est pas téléchargé. Téléchargez-le dans les paramètres de Lecture audio.":
        'El modelo de voz no está descargado. Descárguelo en los ajustes de Lectura en voz alta.',
    'Le modèle sélectionné ne prend pas en charge cette langue. Changez de modèle dans les paramètres de Lecture audio.':
        'El modelo seleccionado no es compatible con este idioma. Cambie el modelo en los ajustes de Lectura en voz alta.',
    'Ce fournisseur ne prend pas en charge cette langue.':
        'Este proveedor no es compatible con este idioma.',
    'Ce fournisseur ne peut pas lire cette langue.': 'Este proveedor no puede leer este idioma.',
    'Le navigateur ne dispose pas de voix pour cette langue.':
        'El navegador no tiene voz para este idioma.',
    'Impossible de vérifier la compatibilité du fournisseur.':
        'No se puede verificar la compatibilidad del proveedor.',
    "Le serveur de voix est injoignable. Vérifiez son adresse et qu'il est démarré.":
        'No se puede contactar con el servidor de voz. Compruebe su dirección y que esté en marcha.',
    "Le serveur de voix n'a pas répondu à temps. Réessayez dans un instant.":
        'El servidor de voz no respondió a tiempo. Inténtelo de nuevo en un instante.',
    'Le serveur de voix a refusé la clé API. Vérifiez-la dans les paramètres de Lecture audio.':
        'El servidor de voz rechazó la clave API. Revísela en los ajustes de Lectura en voz alta.',
    'Le serveur de voix ne trouve pas ce modèle ou cette voix. Vérifiez-les dans les paramètres de Lecture audio.':
        'El servidor de voz no encuentra este modelo o esta voz. Revíselos en los ajustes de Lectura en voz alta.',
    'Le serveur de voix a répondu : {{detail}}': 'El servidor de voz respondió: {{detail}}',
    'Connexion au serveur…': 'Conectando con el servidor…',
    'Le serveur répond : {{models}} modèle(s), {{voices}} voix.':
        'El servidor responde: {{models}} modelo(s), {{voices}} voz/voces.',
    'Le serveur ne liste ni modèle ni voix. Saisissez-les tels que le serveur les attend.':
        'El servidor no indica modelos ni voces. Escríbalos tal como los espera el servidor.',
    'Choisissez une voix du serveur, ou saisissez son identifiant.':
        'Elija una voz del servidor o escriba su identificador.',
    Femme: 'Mujer',
    Homme: 'Hombre',
    Neutre: 'Neutra',
    'Automatique : {{model}}': 'Automático: {{model}}',
    'Laissez vide pour lire chaque document avec le modèle de sa langue.':
        'Déjelo vacío para leer cada documento con el modelo de su idioma.',
    'Toute voix peut lire toutes les langues des modèles avec lesquels elle fonctionne.':
        'Cualquier voz puede leer todos los idiomas de los modelos con los que funciona.',
    'Les voix clonées ne fonctionnent qu’avec ces modèles : {{models}}.':
        'Las voces clonadas solo funcionan con estos modelos: {{models}}.',
    'Le serveur ne propose pas la voix « {{voice}} ». La lecture échouera : choisissez une voix de la liste.':
        'El servidor no ofrece la voz «{{voice}}». La lectura fallará: elija una voz de la lista.',
    'Le serveur ne propose pas le modèle « {{model}} ». La lecture échouera : choisissez un modèle de la liste.':
        'El servidor no ofrece el modelo «{{model}}». La lectura fallará: elija un modelo de la lista.',
    'La voix « {{voice}} » ne peut pas lire la langue de ce texte ({{language}}). Choisissez une autre voix.':
        'La voz «{{voice}}» no puede leer el idioma de este texto ({{language}}). Elija otra voz.',
    'La voix « {{voice}} » ne fonctionne pas avec le modèle « {{model}} » : le serveur refusera de lire.':
        'La voz «{{voice}}» no funciona con el modelo «{{model}}»: el servidor se negará a leer.',
    'Le modèle « {{model}} » lit en {{modelLanguage}}, pas dans la langue de ce texte ({{language}}). Choisissez « Automatique » ou un modèle de cette langue.':
        'El modelo «{{model}}» lee en {{modelLanguage}}, no en el idioma de este texto ({{language}}). Elija «Automático» o un modelo de este idioma.',
    'Aucun modèle du serveur ne lit la langue de ce texte ({{language}}). Le modèle « {{model}} » le lira.':
        'Ningún modelo del servidor lee el idioma de este texto ({{language}}). Lo leerá el modelo «{{model}}».',
    'Voix par défaut du serveur': 'Voz predeterminada del servidor',
    'Autres voix': 'Otras voces',
    'Ajouter une voix clonée': 'Añadir una voz clonada',
    'Créer la voix': 'Crear la voz',
    'Nom de la voix': 'Nombre de la voz',
    'Par exemple : Voix de Papa': 'Por ejemplo: Voz de papá',
    'Extrait de la voix': 'Muestra de la voz',
    'Un enregistrement clair de 10 à 20 secondes, une seule personne qui parle (WAV, MP3, M4A, OGG ou WebM).':
        'Una grabación clara de 10 a 20 segundos de una sola persona hablando (WAV, MP3, M4A, OGG o WebM).',
    'Enregistrement du consentement': 'Grabación del consentimiento',
    'Le serveur demande que la personne lise cette phrase à voix haute pour donner son accord.':
        'El servidor pide que la persona lea esta frase en voz alta para dar su consentimiento.',
    'Le serveur ne donne pas de phrase : enregistrez la personne qui dit autoriser la création de sa voix.':
        'El servidor no da ninguna frase: grabe a la persona diciendo que autoriza la creación de su voz.',
    "J'ai l'autorisation de cette personne pour cloner sa voix.":
        'Tengo el permiso de esta persona para clonar su voz.',
    'Le fichier dépasse 10 Mo.': 'El archivo supera los 10 MB.',
    Clonée: 'Clonada',
    "L'adresse ne doit contenir ni identifiants, ni paramètres après « ? », ni « # ».":
        'La dirección no debe contener credenciales, parámetros después de «?» ni «#».',
    'Ce serveur de voix ne permet pas de cloner des voix.':
        'Este servidor de voz no permite clonar voces.',
    "Le clonage de voix n'est pas activé pour ce compte OpenAI.":
        'La clonación de voz no está activada para esta cuenta de OpenAI.',
    'Serveur compatible OpenAI': 'Servidor compatible con OpenAI',
    'Lit avec votre propre serveur de voix compatible OpenAI, par exemple auto-hébergé (Pocket TTS, Kokoro, Speaches…). Indiquez son adresse ci-dessous.':
        'Lee con su propio servidor de voz compatible con OpenAI, por ejemplo autoalojado (Pocket TTS, Kokoro, Speaches…). Indique su dirección abajo.',
    "L'adresse de votre serveur de voix compatible OpenAI, qui se termine en général par /v1.":
        'La dirección de su servidor de voz compatible con OpenAI, que suele terminar en /v1.',
    "Facultative : laissez vide si votre serveur n'en demande pas.":
        'Opcional: déjela vacía si su servidor no la pide.',
    "Indiquez l'adresse de votre serveur de voix pour commencer, par exemple {{example}}.":
        'Indique la dirección de su servidor de voz para empezar, por ejemplo {{example}}.',
    "Le serveur compatible OpenAI n'est pas configuré. Indiquez son adresse dans les paramètres de Lecture audio.":
        'El servidor compatible con OpenAI no está configurado. Indique su dirección en los ajustes de Lectura en voz alta.',
    'Le service de voix Edge est momentanément surchargé. Réessayez dans un instant.':
        'El servicio de voz de Edge está saturado en este momento. Inténtelo de nuevo en un instante.',
    'Connexion internet indisponible. Vérifiez votre connexion et réessayez.':
        'No hay conexión a internet. Verifique su conexión e inténtelo de nuevo.',
    'La lecture audio a échoué. Vérifiez la configuration du fournisseur.':
        'La reproducción de audio falló. Verifique la configuración del proveedor.',

    // ── History ──
    'Aucune historique': 'Sin historial',

    // ── Search ──
    'Votre recherche doit comporter au moins trois caractères':
        'Su búsqueda debe contener al menos tres caracteres',
    'Erreur lors de la recherche': 'Error durante la búsqueda',

    // ── Search corpus ──
    Livres: 'Libros',
    Livre: 'Libro',
    'Chercher dans': 'Buscar en',
    'Mode de recherche': 'Modo de búsqueda',
    'Trouvé dans {{count}} chapitre': 'Encontrado en {{count}} capítulo',
    'Trouvé dans {{count}} chapitres': 'Encontrado en {{count}} capítulos',
    'Texte des livres non téléchargé : {{languages}}':
        'Texto de los libros no descargado: {{languages}}',
    'Téléchargez-le depuis l’onglet Livres de la barre latérale pour chercher dans ces livres.':
        'Descárguelo desde la pestaña Libros de la barra lateral para buscar en estos libros.',

    // ── Subject ──
    'Créer un sujet': 'Crear un tema',
    'Nom sujet': 'Nombre del tema',
    Enregistrer: 'Guardar',
    'Erreur lors du chargement des sujets': 'Error al cargar los temas',
    'Erreur lors du chargement des éléments du sujet': 'Error al cargar los elementos del tema',
    'Erreur lors de la réorganisation des références':
        'Error al reorganizar las referencias del tema',
    'Sujet créé': 'Tema creado',
    'Un sujet avec ce nom existe déjà.': 'Ya existe un tema con este nombre.',
    'Sujet introuvable': 'Tema no encontrado',
    'Renommer le sujet': 'Renombrar tema',
    'Sujet renommé': 'Tema renombrado',
    Supprimé: 'Eliminado',
    'Aucune référence trouvée dans le sujet: {{name}}':
        'Ninguna referencia encontrada en el tema: {{name}}',

    // ── Backup tab ──
    'Connectez-vous avec Google pour sauvegarder vos données sur Google Drive.':
        'Inicie sesión con Google para guardar sus datos en Google Drive.',
    'Vos données seront restaurées automatiquement lors de la connexion.':
        'Sus datos se restaurarán automáticamente al iniciar sesión.',
    'Connexion Google': 'Inicio de sesión con Google',
    'Synchronisation automatique': 'Sincronización automática',
    'Dernière synchronisation : {{time}}': 'Última sincronización: {{time}}',
    'Accès limité': 'Acceso limitado',
    "Reconnectez-vous et assurez-vous d'avoir autorisé l'accès demandé en cochant les cases qui s'afficheront.":
        'Inicie sesión de nuevo y asegúrese de autorizar el acceso solicitado marcando las casillas que aparecerán.',
    'Erreur de synchronisation': 'Error de sincronización',
    'Connexion réussie. Synchronisation en arrière-plan...':
        'Conexión exitosa. Sincronizando en segundo plano...',
    "Une erreur s'est produite lors de la connexion, réessayez plus tard":
        'Ocurrió un error durante la conexión, inténtelo más tarde',
    "Connexion refusée : vous devez autoriser tous les accès demandés. Reconnectez-vous et cochez toutes les cases d'autorisation.":
        'Conexión rechazada: debe autorizar todos los accesos solicitados. Vuelva a conectarse y marque todas las casillas de autorización.',
    'Synchronisation activée': 'Sincronización activada',
    Déconnexion: 'Cerrar sesión',
    'Se déconnecter de Google ?': '¿Cerrar sesión de Google?',
    'La synchronisation sera arrêtée et les données de connexion supprimées.':
        'La sincronización se detendrá y los datos de inicio de sesión se eliminarán.',
    'Vos données locales seront conservées.': 'Tus datos locales se conservarán.',
    'Déconnexion réussie': 'Sesión cerrada correctamente',
    "Une erreur s'est produite lors de la déconnexion, réessayez plus tard":
        'Ocurrió un error al cerrar sesión, intenta más tarde',
    'Vous êtes connecté maintenant et pouvez fermer cette page.':
        'Ya estás conectado y puedes cerrar esta página.',
    "L'autorisation a échoué. Veuillez réessayer depuis l'application.":
        'La autorización falló. Por favor, inténtalo de nuevo desde la aplicación.',
    'Début de la récupération des données': 'Iniciando recuperación de datos',
    'Préparation de la restauration des données': 'Preparando restauración de datos',
    "Une erreur s'est produite lors de la restauration, veuillez réessayer plus tard":
        'Ocurrió un error durante la restauración, inténtelo más tarde',
    'Vos données ont été restaurées avec succès.': 'Sus datos han sido restaurados con éxito.',
    "Redémarrer l'application": 'Reiniciar la aplicación',
    Restauration: 'Restauración',
    'de données': 'de datos',

    // ── Update tab ──
    "Mise à jour de l'application": 'Actualización de la aplicación',
    'Une nouvelle version est disponible. Cliquez sur le bouton ci-dessous pour démarrer le processus de mise à jour.':
        'Una nueva versión está disponible. Haga clic en el botón de abajo para iniciar la actualización.',
    'Téléchargement de la mise à jour': 'Descargando actualización',
    'Téléchargement terminé': 'Descarga completada',
    "Veuillez cliquer sur le bouton d'installation ci-dessous pour installer la mise à jour.":
        'Haga clic en el botón de instalación a continuación para instalar la actualización.',
    'Erreur !': '¡Error!',
    "Une erreur s'est produite lors de la mise à jour, veuillez réessayer plus tard.":
        'Ocurrió un error durante la actualización, inténtelo más tarde.',
    'Aucune mise à jour disponible': 'No hay actualizaciones disponibles',
    "Vous utilisez déjà la dernière version de l'application.":
        'Ya está utilizando la última versión de la aplicación.',
    Vérifier: 'Verificar',
    'Vérification des mises à jour...': 'Verificando actualizaciones...',
    'Mettre à jour': 'Actualizar',
    'Installer la mise à jour': 'Instalar actualización',
    'Mise à jour disponible': 'Actualización disponible',
    'La version {{version}} est disponible.': 'La versión {{version}} está disponible.',
    'Une nouvelle version est disponible.': 'Una nueva versión está disponible.',
    'Voir la mise à jour': 'Ver actualización',
    'Mise à jour prête': 'Actualización lista',
    "La mise à jour a été téléchargée. Elle sera installée au prochain redémarrage, ou vous pouvez l'installer maintenant.":
        'La actualización se ha descargado. Se instalará en el próximo reinicio, o puede instalarla ahora.',
    'Redémarrer et installer': 'Reiniciar e instalar',
    'Aucune vérification effectuée': 'Aún no se ha realizado ninguna comprobación',
    'Vérifiez si une nouvelle version est disponible.':
        'Compruebe si hay una nueva versión disponible.',
    'Préparation du téléchargement...': 'Preparando la descarga...',
    'Mise à jour automatique indisponible': 'Actualización automática no disponible',
    "Les mises à jour automatiques sont disponibles uniquement dans l'application installée.":
        'Las actualizaciones automáticas solo están disponibles en la aplicación instalada.',
    'Version actuelle': 'Versión actual',
    'Nouvelle version': 'Nueva versión',
    "La mise à jour automatique n'est pas prise en charge pour votre type d'installation. Veuillez télécharger la dernière version depuis le site.":
        'Las actualizaciones automáticas no son compatibles con su tipo de instalación. Descargue la última versión desde el sitio web.',
    "Votre mot de passe administrateur sera demandé pour terminer l'installation.":
        'Se solicitará su contraseña de administrador para completar la instalación.',

    // ── Language manager modal ──
    'Supprimer cette langue ?': '¿Eliminar este idioma?',
    'Les données de cette langue seront supprimées du disque.':
        'Los datos de este idioma se eliminarán del disco.',
    Supprimer: 'Eliminar',
    Annuler: 'Cancelar',
    'Langue téléchargée avec succès': 'Idioma descargado con éxito',
    'Langue mise à jour avec succès': 'Idioma actualizado con éxito',
    'Téléchargez une langue pour commencer': 'Descargue un idioma para comenzar',
    'Rechercher une langue...': 'Buscar un idioma...',
    'Aucune langue trouvée': 'Ningún idioma encontrado',
    'Mes langues': 'Mis idiomas',
    Disponibles: 'Disponibles',
    'Échec de la sélection de la langue': 'Error al seleccionar el idioma',
    'Langue supprimée': 'Idioma eliminado',

    // ── Custom documents modal ──
    'Documents ajoutés': 'Documentos añadidos',
    'Erreur lors du chargement des documents': 'Error al cargar los documentos',
    'Rechercher...': 'Buscar...',
    Ajouter: 'Añadir',
    'Nom du document': 'Nombre del documento',
    'Ce nom existe déjà': 'Este nombre ya existe',
    'Seul le format PDF est pris en charge.': 'Solo se admite el formato PDF.',
    'Un document avec ce nom existe déjà.': 'Ya existe un documento con este nombre.',
    'Choisir un fichier PDF': 'Elegir un archivo PDF',
    'Document supprimé': 'Documento eliminado',
    'Langue du document': 'Idioma del documento',
    'Langue modifiée': 'Idioma cambiado',
    'La langue du document ne correspond pas à la langue active. Changez la langue dans les paramètres.':
        'El idioma del documento no coincide con el idioma activo. Cambie el idioma en los ajustes.',
    'La langue du document ne correspond pas à la langue active ({{language}}). Changez la langue dans les paramètres.':
        'El idioma del documento no coincide con el idioma activo ({{language}}). Cambie el idioma en los ajustes.',
    'Traitement...': 'Procesando...',
    Retour: 'Volver',
    "Erreur lors de l'extraction du document.": 'Error al extraer el documento.',
    'Document ajouté': 'Documento añadido',

    // ── Highlight modal ──
    Souligner: 'Resaltar',
    Couleur: 'Color',
    Jaune: 'Amarillo',
    Vert: 'Verde',
    Bleu: 'Azul',
    'Vert clair': 'Verde claro',
    'Bleu ciel': 'Azul cielo',
    Rose: 'Rosa',
    Orange: 'Naranja',
    Violet: 'Violeta',
    Turquoise: 'Turquesa',
    Rouge: 'Rojo',
    Menthe: 'Menta',
    Pêche: 'Melocotón',
    Lavande: 'Lavanda',
    Corail: 'Coral',
    Cyan: 'Cian',
    Lime: 'Lima',
    Commentaire: 'Comentario',
    'Ajouter un commentaire (optionnel)': 'Añadir un comentario (opcional)',
    'Surlignage enregistré': 'Resaltado guardado',
    "Erreur lors de l'enregistrement": 'Error al guardar',

    // ── Document audio player ──
    'Langue: {{name}}': 'Idioma: {{name}}',

    // ── Bible version selector ──

    // ── Delete button ──
    'Confirmer la suppression?': '¿Confirmar eliminación?',
    Oui: 'Sí',
    Non: 'No',

    // ── Note references modal ──
    'Lier ce paragraphe à une référence de la note :':
        'Vincular este párrafo a una referencia de la nota:',
    "Aucune note n'est actuellement sélectionnée": 'Ninguna nota está seleccionada actualmente',
    'Aucune référence disponible': 'Ninguna referencia disponible',
    'Lié à : {{title}}': 'Vinculado a: {{title}}',
    'Aucun document attribué': 'Ningún documento asignado',
    'Ajouter à cette référence': 'Añadir a esta referencia',
    'Ajouté à la note': 'Añadido a la nota',
    "Erreur lors de l'ajout à la note": 'Error al añadir a la nota',

    // ── Other traductions modal ──
    'Traductions du document: {{title}}': 'Traducciones del documento: {{title}}',
    'Sources de traduction': 'Fuentes de traducción',
    'Traduction {{id}}': 'Traducción {{id}}',
    'Basculer vers cette traduction': 'Cambiar a esta traducción',
    'Autres langues': 'Otros idiomas',
    'Langue: {{code}}': 'Idioma: {{code}}',
    'Ouvrir le document': 'Abrir documento',
    'Aucune autre traduction disponible': 'No hay otras traducciones disponibles',

    // ── Subject select modal ──
    'Choiser un sujet': 'Elegir un tema',
    'Choisir un sujet': 'Elegir un tema',
    'Ajouté au sujet': 'Añadido al tema',
    "Erreur lors de l'ajout au sujet": 'Error al añadir al tema',

    // ── Document tabs ──
    'Fermer tous les onglets': 'Cerrar todas las pestañas',
    'Voulez-vous vraiment fermer tous les onglets ?': '¿Realmente desea cerrar todas las pestañas?',
    'Tout fermer': 'Cerrar todo',
    Fermer: 'Cerrar',
    'Fermer les autres': 'Cerrar las demás',
    'Fermer à droite': 'Cerrar a la derecha',

    // ── Sync listener ──
    'Session Google expirée. Le compte a été déconnecté. Reconnectez-vous dans les paramètres de sauvegarde.':
        'Sesión de Google expirada. La cuenta ha sido desconectada. Reconéctese en la configuración de copia de seguridad.',

    // ── Layout ──
    'Chargement des données...': 'Cargando datos...',
    'Synchronisation en cours...': 'Sincronizando...',
    'Synchronisation... {{processed}}/{{total}}': 'Sincronizando... {{processed}}/{{total}}',

    // ── Paragraph navigator modal ──
    'Sélectionnez un paragraphe': 'Seleccione un párrafo',
    'Aucun paragraphe': 'Sin párrafos',
    'Sélectionnez un verset': 'Seleccione un versículo',
    'Aucun verset': 'Sin versículos',

    // ── Sermon paragraph ──
    'Surlignage supprimé': 'Resaltado eliminado',
    'Erreur lors de la suppression': 'Error al eliminar',
    'Supprimer le surlignage': 'Eliminar resaltado',

    // ── Sermon header ──
    Pause: 'Pausa',
    Écouter: 'Escuchar',
    "Écouter l'audio": 'Escuchar audio',
    'Pause audio': 'Pausar audio',
    Traductions: 'Traducciones',
    Rechercher: 'Buscar',

    // ── Bible document view ──
    'Chapitre {{chapter}}': 'Capítulo {{chapter}}',
    'Chapitre précédent': 'Capítulo anterior',
    'Chapitre suivant': 'Capítulo siguiente',

    // ── Search result list ──
    'Trouvé dans {{count}} document': 'Encontrado en {{count}} documento',
    'Trouvé dans {{count}} documents': 'Encontrado en {{count}} documentos',
    'page ({{current}}/{{total}})': 'página ({{current}}/{{total}})',
    'Aucun résultat trouvé': 'Ningún resultado encontrado',

    // ── Bible search ──
    'Nouveau Testament': 'Nuevo Testamento',
    'Ancien Testament': 'Antiguo Testamento',
    'Trouvé dans {{count}} verset': 'Encontrado en {{count}} versículo',
    'Trouvé dans {{count}} versets': 'Encontrado en {{count}} versículos',

    // ── Bible content ──
    'Aucune Bible disponible pour cette langue': 'No hay Biblia disponible para este idioma',
    'Aucune version biblique active disponible.':
        'No hay ninguna versión bíblica activa disponible.',
    Ancien: 'Antiguo',
    Testament: 'Testamento',

    // ── Books ──
    '1 chapitre': '1 capítulo',
    '{{count}} chapitres': '{{count}} capítulos',
    '1 pierre': '1 piedra',
    '{{count}} pierres': '{{count}} piedras',
    'Ce livre n’existe pas en texte dans votre langue. Il est affiché en {{language}}.':
        'Este libro no tiene texto en su idioma. Se muestra en {{language}}.',
    'Impossible de charger les livres': 'No se pudieron cargar los libros',
    'Aucun livre disponible': 'No hay libros disponibles',
    'Nouvelle version du texte': 'Nueva versión del texto',
    'Mise à jour du texte…': 'Actualizando el texto…',
    'La mise à jour a échoué.': 'La actualización falló.',
    'Le téléchargement a échoué.': 'La descarga falló.',
    'Texte des livres non téléchargé': 'Texto de los libros no descargado',
    'Téléchargement du texte…': 'Descargando el texto…',
    'Préparation…': 'Preparando…',
    'Installation…': 'Instalando…',
    '{{done}} sur {{total}}': '{{done}} de {{total}}',
    '{{percent}} %': '{{percent}} %',
    'Vérifiez votre connexion Internet, puis réessayez.':
        'Compruebe su conexión a Internet y vuelva a intentarlo.',
    'Le texte des livres est prêt': 'El texto de los libros está listo',
    'Texte des livres mis à jour': 'Texto de los libros actualizado',
    'Le texte actuel reste utilisable.': 'El texto actual sigue disponible.',
    'Télécharger ({{size}})': 'Descargar ({{size}})',
    Chapitre: 'Capítulo',
    'Rechercher un chapitre': 'Buscar un capítulo',
    'Impossible de charger les chapitres': 'No se pudieron cargar los capítulos',
    'Aucun chapitre trouvé': 'No se encontró ningún capítulo',
    'Sections du chapitre': 'Secciones del capítulo',
    'Ce chapitre n’a pas de sections': 'Este capítulo no tiene secciones',
    'Aller à la page': 'Ir a la página',
    Page: 'Página',
    Aller: 'Ir',
    'Numéro de page': 'Número de página',
    'Pages de ce chapitre': 'Páginas de este capítulo',
    'Ce chapitre n’a pas de pages imprimées': 'Este capítulo no tiene páginas impresas',
    'Toute page du livre, de {{first}} à {{last}}':
        'Cualquier página del libro, de la {{first}} a la {{last}}',
    'Saisissez un numéro de page de {{first}} à {{last}}.':
        'Escriba un número de página de {{first}} a {{last}}.',
    'La page {{page}} n’est pas dans ce livre. Choisissez une page de {{first}} à {{last}}.':
        'La página {{page}} no está en este libro. Elija una página de {{first}} a {{last}}.',
    'Le texte de ce livre n’est pas téléchargé': 'El texto de este libro no está descargado',
    'Téléchargez le texte pour lire ce chapitre.': 'Descargue el texto para leer este capítulo.',
    'Cette prédication n’est plus disponible dans cette langue':
        'Esta predicación ya no está disponible en este idioma',
    'Mettez à jour la langue dans Paramètres › Bibliothèque.':
        'Actualice el idioma en Configuración › Biblioteca.',
    'Ce chapitre est introuvable': 'No se encuentra este capítulo',
    'Ce passage du livre est introuvable dans la bibliothèque.':
        'Este pasaje del libro no está en la biblioteca.',
    'Livre introuvable dans la bibliothèque': 'El libro no está en la biblioteca',
    'Page seule : passage ambigu': 'Solo una página: pasaje ambiguo',
    'Chapitre introuvable': 'Capítulo no encontrado',
    'Pierre absente de votre édition': 'Piedra ausente de su edición',
    'Impossible de charger ce chapitre': 'No se pudo cargar este capítulo',
    "Cette prédication n'est pas dans la bibliothèque": 'Esta predicación no está en la biblioteca',
    'Ouvrir la prédication « {{title}} »': 'Abrir la predicación «{{title}}»',
    matin: 'mañana',
    'après-midi': 'tarde',
    soir: 'noche',

    // ── Notes ──
    'Erreur lors du chargement des notes': 'Error al cargar las notas',
    'Note supprimée': 'Nota eliminada',
    'Note introuvable ou vide': 'Nota no encontrada o vacía',
    'Aucun modèle Sherpa-ONNX installé': 'Ningún modelo Sherpa-ONNX instalado',
    'Aucun modèle local GGUF trouvé dans ~/.wmb-table/ai-models.':
        'No se encontró ningún modelo local GGUF en ~/.wmb-table/ai-models.',
    'Le modèle local n\u2019est pas chargé.': 'El modelo local no está cargado.',
    'Erreur lors de la création de la note': 'Error al crear la nota',
    'Nouvelle note': 'Nueva nota',
    'Aucune note': 'Sin notas',

    // ── Inline search bar ──
    'Aller au paragraphe': 'Ir al párrafo',

    // ── Document types from newer versions ──
    'Ce document nécessite une version plus récente de Wmb Table.':
        'Este documento necesita una versión más reciente de Wmb Table.',

    // ── Langue label ──
    'Langue:': 'Idioma:',

    // ── Sermon content header ──
    'Date:': 'Fecha:',
    'Traduction:': 'Traducción:',

    // ── Search input ──
    'Au moins un mot': 'Al menos una palabra',
    'Tous les mots': 'Todas las palabras',
    'Phrase exacte': 'Frase exacta',
    'Faites vos recherches ici': 'Busque aquí',

    // ── Search result item ──
    '{{count}} correspondance': '{{count}} coincidencia',
    '{{count}} correspondances': '{{count}} coincidencias',
    'Voir moins': 'Ver menos',
    'Voir tout ({{count}})': 'Ver todo ({{count}})',

    // ── Editor ──
    'Le nom entré est invalid': 'El nombre ingresado no es válido',
    Modifié: 'Modificado',
    Enregistré: 'Guardado',
    Alerte: 'Alerta',
    "Semble que votre note n'a pas de contenu, si vous continuez cette note sera inconsidérée et elle sera supprimée":
        'Parece que su nota no tiene contenido; si continúa, esta nota será ignorada y eliminada',
    Continuer: 'Continuar',
    'Activer le mode lecture': 'Activar modo lectura',
    'Désactiver le mode lecture': 'Desactivar modo lectura',
    Exporter: 'Exportar',
    'Exporter au format PDF': 'Exportar a PDF',
    'Exporter au format DOCX': 'Exportar a DOCX',
    'Exporter en PDF': 'Exportar a PDF',
    "Erreur lors de l'export PDF": 'Error al exportar PDF',
    'PDF exporté avec succès': 'PDF exportado con éxito',
    'La référence est invalide': 'La referencia no es válida',
    'La référence biblique est invalide': 'La referencia bíblica no es válida',
    'Référence supprimée': 'Referencia eliminada',
    'Cliquez droit sur une référence pour la supprimer':
        'Haga clic derecho en una referencia para eliminarla',
    'Référence sermon: {{label}}': 'Referencia del sermón: {{label}}',
    'Référence Bible: {{label}}': 'Referencia bíblica: {{label}}',
    'Aucune sélection trouvée pour la référence': 'No se encontró selección para la referencia',
    'Référence sermon': 'Referencia del sermón',
    'Référence Bible': 'Referencia bíblica',
    'Supprimer la référence': 'Eliminar referencia',
    Français: 'Francés',
    English: 'Inglés',

    // ── References modal ──
    'Référence: {{label}}': 'Referencia: {{label}}',
    "Aucun document n'a été attribué pour cette référence":
        'No se ha asignado ningún documento para esta referencia',
    'Verset supprimé': 'Versículo eliminado',
    'Le verset cliqué existe déjà dans la références !':
        '¡El versículo seleccionado ya existe en las referencias!',
    'Verset ajouté': 'Versículo añadido',
    'Aucun verset sélectionné': 'Ningún versículo seleccionado',
    'Ajouter des versets': 'Añadir versículos',

    // ── Error boundary ──
    "Une erreur inattendue s'est produite": 'Se produjo un error inesperado',
    "Recharger l'application": 'Recargar la aplicación',

    // ── Native menu ──
    '&Fichier': '&Archivo',
    '&Fermer': '&Salir',
    Éditer: 'Editar',
    Défaire: 'Deshacer',
    Refaire: 'Rehacer',
    Couper: 'Cortar',
    Copier: 'Copiar',
    Coller: 'Pegar',
    'Tout sélectionner': 'Seleccionar todo',
    '&Vue': '&Vista',
    'Basculer la barre latérale': 'Alternar barra lateral',
    'Changer de menu': 'Cambiar menú',
    "Changer d'option": 'Cambiar opción',
    'Mode lecture': 'Modo lectura',
    'Quitter le mode lecture': 'Salir del modo lectura',
    'Basculer en plein écran': 'Pantalla completa',
    Aide: 'Ayuda',
    Documentation: 'Documentación',
    'Nous contacter': 'Contáctenos',
    'À propos': 'Acerca de',
    Produit: 'Producto',
    'Site web': 'Sitio web',
    Auteur: 'Autor',
    Licence: 'Licencia',
    "Aujourd'hui": 'Hoy',
    'Aucun document consulté ce jour': 'Ningún documento consultado este día',
    Renommer: 'Renombrar',
    Traduction: 'Traducción',
    'Texte copié': 'Texto copiado',
    'Copier le texte sélectionné': 'Copiar el texto seleccionado',
    'Impossible de copier le texte.': 'No se pudo copiar el texto.',
    'Sélectionnez du texte à souligner': 'Seleccione texto para resaltar',
    'Ajouter au sujet': 'Añadir al tema',
    'Ajouter à la note': 'Añadir a la nota',
    'Trouver des prédications similaires': 'Buscar predicaciones similares',
    'Prédications similaires': 'Predicaciones similares',
    'Aucune prédication similaire trouvée': 'No se encontraron predicaciones similares',
    Prédication: 'Predicación',
    Document: 'Documento',
    Référence: 'Referencia',
    'Sauvegarde de données': 'Guardando datos',
    'Restauration de données': 'Restaurando datos',

    // ── General ──
    sermons: 'sermones',
    disponible: 'disponible',
    "Erreur lors de l'initialisation de l'application": 'Error de inicialización de la aplicación',
    'Une erreur inattendue est survenue.': 'Se produjo un error inesperado.',
    'Mémoriser la position de lecture': 'Recordar la posición de lectura',
    "Rouvrez un document là où vous l'aviez laissé la dernière fois.":
        'Reabra un documento donde lo dejó la última vez.',
    "Impossible d'enregistrer le paramètre": 'No se pudo guardar la configuración',
    "Nombre maximum d'onglets": 'Número máximo de pestañas',
    'Les onglets les plus anciens seront fermés automatiquement lorsque la limite est atteinte ({{min}}-{{max}}).':
        'Las pestañas más antiguas se cerrarán automáticamente cuando se alcance el límite ({{min}}-{{max}}).',
    chapitres: 'capítulos',
    chapitre: 'capítulo',

    // ── Welcome ──
    Commencer: 'Comenzar',
    'Bienvenue dans Wmb Table': 'Bienvenido a Wmb Table',
    'Votre espace pour lire, étudier et préparer vos prédications.':
        'Su espacio para leer, estudiar y preparar sus predicaciones.',
    'Prédications et Bible': 'Predicaciones y Biblia',
    'Ouvrez les prédications et la Bible dans des onglets, naviguez par paragraphe.':
        'Abra las predicaciones y la Biblia en pestañas, navegue por párrafo.',
    'Prenez des notes, classez vos passages par sujets avec des références.':
        'Tome notas, organice sus pasajes por tema con referencias.',
    'Recherche complète': 'Búsqueda completa',
    'Recherchez dans le contenu des prédications, la Bible et vos documents.':
        'Busque dentro del contenido de las predicaciones, la Biblia y sus documentos.',
    'Surlignez les passages importants avec des couleurs et retrouvez-les facilement.':
        'Resalte los pasajes importantes con colores y encuéntrelos fácilmente.',
    'Écoutez les prédications avec plusieurs voix disponibles.':
        'Escuche las predicaciones con varias voces disponibles.',
    'Posez des questions et obtenez des réponses avec des références cliquables.':
        'Haga preguntas y obtenga respuestas con referencias clicables.',

    // ── Theme ──
    Apparence: 'Apariencia',
    'Taille du texte': 'Tamaño del texto',
    "Langue de l'interface": 'Idioma de la interfaz',
    "Détermine la langue des menus, boutons et messages de l'application.":
        'Controla el idioma de menús, botones y mensajes de la aplicación.',
    "Automatique suit la langue active de la bibliothèque quand elle est disponible pour l'interface.":
        'Automático sigue el idioma activo de la biblioteca cuando está disponible para la interfaz.',
    'Langue active de la bibliothèque : {{libraryLanguage}}.':
        'Idioma activo de la biblioteca: {{libraryLanguage}}.',
    "Langue de l'interface actuelle : {{uiLanguage}}.":
        'Idioma actual de la interfaz: {{uiLanguage}}.',
    "Comme la langue active de la bibliothèque n'est pas prise en charge pour l'interface, l'application utilise {{fallbackLanguage}}.":
        'Como el idioma activo de la biblioteca no está disponible para la interfaz, la aplicación usa {{fallbackLanguage}}.',
    "Aucune langue de bibliothèque n'est définie pour le moment.":
        'No hay ningún idioma de biblioteca definido por el momento.',
    "L'interface est verrouillée sur {{uiLanguage}}.": 'La interfaz está fijada en {{uiLanguage}}.',
    'La langue active de la bibliothèque est aussi {{libraryLanguage}}.':
        'El idioma activo de la biblioteca también es {{libraryLanguage}}.',
    "Utilisez Automatique si vous voulez garder la langue de l'interface synchronisée avec la langue active de la bibliothèque.":
        'Use Automático si quiere mantener sincronizado el idioma de la interfaz con el idioma activo de la biblioteca.',
    'Automatique suit la langue active de la bibliothèque. Actuellement : {{uiLanguage}}.':
        'Automático sigue el idioma activo de la biblioteca. Actualmente: {{uiLanguage}}.',
    "La langue active de la bibliothèque, {{libraryLanguage}}, n'est pas disponible pour l'interface. L'application utilise {{fallbackLanguage}}.":
        'El idioma activo de la biblioteca, {{libraryLanguage}}, no está disponible para la interfaz. La aplicación usa {{fallbackLanguage}}.',
    'Automatique utilise actuellement {{uiLanguage}}.':
        'Automático usa actualmente {{uiLanguage}}.',
    "L'interface est fixée sur {{uiLanguage}}. Utilisez Automatique pour la garder synchronisée avec la bibliothèque.":
        'La interfaz está fijada en {{uiLanguage}}. Use Automático para mantenerla sincronizada con la biblioteca.',
    "L'interface est fixée sur {{uiLanguage}}. Bibliothèque : {{libraryLanguage}}.":
        'La interfaz está fijada en {{uiLanguage}}. Biblioteca: {{libraryLanguage}}.',
    "L'interface est fixée sur {{uiLanguage}}.": 'La interfaz está fijada en {{uiLanguage}}.',
    Automatique: 'Automático',
    Petit: 'Pequeño',
    Normal: 'Normal',
    Grand: 'Grande',
    'Très grand': 'Muy grande',
    Clair: 'Claro',
    Sombre: 'Oscuro',
    Système: 'Sistema',
    'Utilise le thème clair en journée et le thème sombre le soir.':
        'Usa el tema claro durante el día y el tema oscuro por la noche.',
    "Suit automatiquement l'apparence définie par votre système.":
        'Sigue automáticamente la apariencia definida por su sistema.',
    'Utilise toujours le thème clair.': 'Usa siempre el tema claro.',
    'Utilise toujours le thème sombre.': 'Usa siempre el tema oscuro.',

    // ── Inline help ──
    'Comprendre cette page': 'Entender esta página',
    'Regroupez vos versets et passages par thème.': 'Agrupe sus versículos y pasajes por tema.',
    'À quoi servent les sujets ?': '¿Para qué sirven los temas?',
    "Les sujets rassemblent des versets, passages de prédications et extraits de documents autour d'un même thème.":
        'Los temas reúnen versículos, pasajes de predicaciones y extractos de documentos alrededor de un mismo tema.',
    'Créez un sujet pour chaque thème important que vous préparez.':
        'Cree un tema para cada asunto importante que esté preparando.',
    'Ajoutez des références depuis la lecture ou depuis la Bible.':
        'Añada referencias desde la lectura o desde la Biblia.',
    "Réorganisez les références dans l'ordre qui vous aide le mieux.":
        'Reorganice las referencias en el orden que más le ayude.',
    'Utilisez plutôt les notes pour écrire vos idées longues, vos plans et vos commentaires personnels.':
        'Use más bien las notas para escribir sus ideas largas, esquemas y comentarios personales.',
    'Gardez vos plans, idées et références dans un seul endroit.':
        'Guarde sus esquemas, ideas y referencias en un solo lugar.',
    'À quoi servent les notes ?': '¿Para qué sirven las notas?',
    'Les notes gardent vos idées, plans et repères de préparation dans un seul endroit.':
        'Las notas guardan sus ideas, esquemas y referencias de preparación en un solo lugar.',
    'Créez une note par message, étude ou projet.':
        'Cree una nota por mensaje, estudio o proyecto.',
    'Ajoutez des références vers la Bible ou les prédications pour retrouver la source plus tard.':
        'Añada referencias hacia la Biblia o las predicaciones para encontrar la fuente más tarde.',
    'Utilisez les sujets pour classer des références, et les notes pour développer votre pensée.':
        'Use los temas para clasificar referencias y las notas para desarrollar su pensamiento.',
    'À quoi servent les réglages de Lecture audio ?':
        '¿Para qué sirven los ajustes de Texto a voz?',
    'Cet onglet configure la voix qui lira vos prédications, chapitres bibliques et documents personnels.':
        'Esta pestaña configura la voz que leerá sus predicaciones, capítulos bíblicos y documentos personales.',
    'Choisissez un fournisseur et une voix.': 'Elija un proveedor y una voz.',
    'Testez la lecture et ajustez la vitesse.': 'Pruebe la lectura y ajuste la velocidad.',
    "Réglez le surlignage, l'introduction et le cache audio.":
        'Ajuste el resaltado, la introducción y la caché de audio.',
    'Si vous voulez quelque chose de simple, gardez le fournisseur proposé puis testez une voix.':
        'Si quiere algo sencillo, mantenga el proveedor propuesto y luego pruebe una voz.',
    "À quoi servent les réglages de l'assistant ?": '¿Para qué sirven los ajustes del asistente?',
    "Cet onglet choisit le service d'IA de l'assistant et la façon dont il répond.":
        'Esta pestaña elige el servicio de IA del asistente y cómo responde.',
    'Sélectionnez un fournisseur local, cloud ou personnalisé.':
        'Seleccione un proveedor local, en la nube o personalizado.',
    'Définissez la langue et le modèle utilisés pour les réponses.':
        'Defina el idioma y el modelo usados para las respuestas.',
    'Comment fonctionne la recherche ?': '¿Cómo funciona la búsqueda?',
    'Cette page recherche dans les prédications de votre bibliothèque et vous ramène directement au bon passage.':
        'Esta página busca en las predicaciones de su biblioteca y le lleva directamente al pasaje correcto.',
    'Entrez au moins trois caractères pour lancer une recherche.':
        'Introduzca al menos tres caracteres para iniciar una búsqueda.',
    'Choisissez le mode selon que vous cherchez un mot, plusieurs mots ou une phrase exacte.':
        'Elija el modo según busque una palabra, varias palabras o una frase exacta.',
    'Ouvrez un résultat pour aller directement au paragraphe correspondant.':
        'Abra un resultado para ir directamente al párrafo correspondiente.',
    'Retrouvez rapidement un mot, une expression ou un thème dans les prédications.':
        'Encuentre rápidamente una palabra, una expresión o un tema en las predicaciones.',
    'À quoi servent les soulignages ?': '¿Para qué sirven los subrayados?',
    'Cette page rassemble tous les passages marqués pendant vos lectures.':
        'Esta página reúne todos los pasajes marcados durante sus lecturas.',
    'Retrouvez rapidement les passages importants que vous avez gardés.':
        'Recupere rápidamente los pasajes importantes que guardó.',
    'Filtrez par mot-clé dans le texte, le titre ou le commentaire.':
        'Filtre por palabra clave en el texto, el título o el comentario.',
    'Rouvrez le document exact ou exportez la liste en PDF.':
        'Vuelva a abrir el documento exacto o exporte la lista en PDF.',
    'Les soulignages se créent dans la vue de lecture, pas sur cette page.':
        'Los subrayados se crean en la vista de lectura, no en esta página.',
    'Revoyez tous les passages marqués pendant vos lectures.':
        'Revise todos los pasajes marcados durante sus lecturas.',
    'La Bible vous aide à ouvrir rapidement un chapitre dans la lecture, comparer les versions et retrouver un passage sans quitter votre préparation.':
        'La Biblia le ayuda a abrir rápidamente un capítulo en la lectura, comparar versiones y encontrar un pasaje sin salir de su preparación.',
    "Elle sert de point d'entrée vers la lecture biblique dans l'application.":
        'Sirve como punto de entrada hacia la lectura bíblica en la aplicación.',
    'Une fois le chapitre ouvert, vous profitez des outils de lecture du document.':
        'Una vez abierto el capítulo, aprovecha las herramientas de lectura del documento.',
    'Elle vous aide aussi à parcourir les livres, comparer les versions et lancer une recherche biblique dédiée.':
        'También le ayuda a recorrer los libros, comparar versiones y lanzar una búsqueda bíblica dedicada.',
    "C'est le chemin le plus direct pour ouvrir un livre ou un chapitre dans la vue de lecture.":
        'Es el camino más directo para abrir un libro o un capítulo en la vista de lectura.',
    'Utilisez cette page pour parcourir la Bible plus calmement.':
        'Use esta página para recorrer la Biblia con más calma.',
    'Utilisez la barre latérale pour ouvrir vite un chapitre. Utilisez cette page quand vous voulez explorer, comparer ou rechercher plus précisément.':
        'Use la barra lateral para abrir rápido un capítulo. Use esta página cuando quiera explorar, comparar o buscar con más precisión.',
    'Ce que cette fonction vous apporte': 'Lo que esta función le aporta',
    'Pour commencer': 'Para empezar',
    'Elle évite de refaire les mêmes recherches chaque fois que vous préparez un thème.':
        'Evita repetir las mismas búsquedas cada vez que prepara un tema.',
    'Elle garde ensemble vos meilleures références bibliques et vos passages de prédications.':
        'Mantiene juntas sus mejores referencias bíblicas y sus pasajes de predicaciones.',
    "Elle vous aide à construire un ordre clair pour l'étude, la prédication ou l'export PDF.":
        'Le ayuda a construir un orden claro para el estudio, la predicación o la exportación en PDF.',
    "Elle aide à organiser vos références dans un ordre utile pour l'étude, la prédication ou l'export PDF.":
        'Ayuda a organizar sus referencias en un orden útil para el estudio, la predicación o la exportación en PDF.',
    'Elle sert à développer votre pensée, vos plans et vos commentaires personnels.':
        'Sirve para desarrollar su pensamiento, sus esquemas y sus comentarios personales.',
    'Elle sert à développer vos idées, vos plans et vos commentaires personnels.':
        'Sirve para desarrollar sus ideas, sus esquemas y sus comentarios personales.',
    'Elle vous aide à garder vos idées de préparation dans un espace plus libre que les sujets.':
        'Le ayuda a guardar sus ideas de preparación en un espacio más libre que los temas.',
    'Elle vous offre un espace de préparation plus libre et plus personnel que les sujets.':
        'Le ofrece un espacio de preparación más libre y más personal que los temas.',
    'Elle peut aussi contenir des références vers la Bible ou les prédications pour retrouver la source plus tard.':
        'También puede contener referencias hacia la Biblia o las predicaciones para encontrar la fuente más tarde.',
    'Elle peut garder des références vers la Bible ou les prédications pour retrouver vos sources rapidement.':
        'Puede guardar referencias hacia la Biblia o las predicaciones para encontrar sus fuentes rápidamente.',
    'Elle vous permet de confirmer rapidement un passage, comparer des versets et garder la Bible dans votre flux de travail.':
        'Le permite confirmar rápidamente un pasaje, comparar versículos y mantener la Biblia dentro de su flujo de trabajo.',
    'Elle réunit la lecture, les versions bibliques et la recherche au même endroit.':
        'Reúne la lectura, las versiones bíblicas y la búsqueda en un mismo lugar.',
    "Elle permet d'écouter vos contenus au lieu de seulement les lire.":
        'Permite escuchar sus contenidos en lugar de solo leerlos.',
    'Elle est utile pour suivre un texte, relire pendant un déplacement ou continuer votre étude en audio.':
        'Es útil para seguir un texto, repasar durante un desplazamiento o continuar su estudio en audio.',
    "Elle contrôle aussi l'expérience de lecture: voix, vitesse, surlignage et comportement audio.":
        'También controla la experiencia de escucha: voz, velocidad, resaltado y comportamiento de audio.',
    "L'assistant peut aider à explorer un thème, retrouver des références et comparer plus vite plusieurs contenus.":
        'El asistente puede ayudar a explorar un tema, encontrar referencias y comparar varios contenidos más rápido.',
    'Cet onglet détermine quel service il utilise et dans quelle langue il travaille.':
        'Esta pestaña determina qué servicio usa y en qué idioma trabaja.',
    'Vous pouvez choisir une solution locale, cloud ou personnalisée selon vos besoins.':
        'Puede elegir una solución local, en la nube o personalizada según sus necesidades.',
    'Ajoutez votre clé API si le service en demande une.':
        'Añada su clave API si el servicio la pide.',
    'Elle sert à retrouver rapidement un mot, un thème, un lieu ou une expression dans les prédications.':
        'Sirve para encontrar rápidamente una palabra, un tema, un lugar o una expresión en las predicaciones.',
    'Elle évite de parcourir manuellement plusieurs documents quand vous savez déjà ce que vous cherchez.':
        'Evita recorrer manualmente varios documentos cuando ya sabe lo que está buscando.',
    'Elle vous ramène directement au paragraphe utile quand vous ouvrez un résultat.':
        'Le lleva directamente al párrafo útil cuando abre un resultado.',
    'Elle vous donne une vue unique de tous les passages importants que vous avez repérés.':
        'Le ofrece una vista única de todos los pasajes importantes que ha marcado.',
    'Elle aide à revoir vos découvertes sans devoir rouvrir chaque document un par un.':
        'Ayuda a revisar sus hallazgos sin tener que reabrir cada documento uno por uno.',
    'Elle permet aussi de filtrer, rouvrir la source exacte ou exporter la liste en PDF.':
        'También permite filtrar, reabrir la fuente exacta o exportar la lista en PDF.',
    'Télécharger une version': 'Descargar una versión',
    "Télécharger d'autres versions": 'Descargar otras versiones',
    'Versions bibliques': 'Versiones bíblicas',
    'Utiliser cette version': 'Usar esta versión',
    'Téléchargement de {{name}}': 'Descargando {{name}}',
    'Toutes les versions bibliques de cette langue sont installées.':
        'Todas las versiones bíblicas de este idioma están instaladas.',
    '{{count}} versions à télécharger': '{{count}} versiones para descargar',

    // ── Notes editor toolbar (Tiptap) ──
    'Annuler la modification': 'Deshacer',
    Rétablir: 'Rehacer',
    'Style de paragraphe': 'Estilo de párrafo',
    Police: 'Fuente',
    'Taille de la police': 'Tamaño de fuente',
    'Langue du texte': 'Idioma del texto',
    Gras: 'Negrita',
    Italique: 'Cursiva',
    Souligné: 'Subrayado',
    Barré: 'Tachado',
    Indice: 'Subíndice',
    Exposant: 'Superíndice',
    'Couleur du texte': 'Color del texto',
    Surlignage: 'Resaltado',
    'Aligner à gauche': 'Alinear a la izquierda',
    Centrer: 'Centrar',
    'Aligner à droite': 'Alinear a la derecha',
    Justifier: 'Justificar',
    'Liste à puces': 'Lista con viñetas',
    'Liste numérotée': 'Lista numerada',
    'Liste de tâches': 'Lista de tareas',
    'Réduire le retrait': 'Reducir sangría',
    'Augmenter le retrait': 'Aumentar sangría',
    'Supprimer le lien': 'Quitar enlace',
    'Ajouter un lien': 'Añadir enlace',
    'Modifier le lien': 'Editar enlace',
    Citation: 'Cita',
    'Insérer un tableau': 'Insertar tabla',
    'Supprimer le tableau': 'Eliminar tabla',
    'Ligne horizontale': 'Línea horizontal',
    'Saut de page': 'Salto de página',
    'Adresse du lien': 'URL del enlace',
    'Langue par défaut': 'Idioma predeterminado',
    'Par défaut': 'Predeterminado',
    'Titre {{n}}': 'Encabezado {{n}}',
    'Commencez à écrire votre note…': 'Empieza a escribir tu nota…',
    'Code en ligne': 'Código en línea',
    'Bloc de code': 'Bloque de código',
    'Effacer la mise en forme': 'Borrar formato',
    'Ajouter une ligne': 'Añadir fila',
    'Ajouter une colonne': 'Añadir columna',
    'Supprimer la ligne': 'Eliminar fila',
    'Supprimer la colonne': 'Eliminar columna',
    'Fusionner les cellules': 'Combinar celdas',
    'Séparer la cellule': 'Dividir celda',
    "La note n'a pas de contenu à exporter": 'La nota no tiene contenido para exportar',
    "Impossible d'exporter la note en PDF": 'No se pudo exportar la nota como PDF',
    "Impossible d'exporter la note en DOCX": 'No se pudo exportar la nota como DOCX',

    // ── Misc UI labels ──
    'Aucun résultat pour "{{query}}"': 'Ningún resultado para "{{query}}"',
    'Connexion réussie': 'Conexión correcta',
    'Échec de la connexion': 'Error de conexión',
    'Génération en cours': 'Generación en curso',
    "La version {{version}} est disponible. La mise à jour automatique n'est pas prise en charge pour votre type d'installation. Veuillez télécharger la nouvelle version depuis le site.":
        'La versión {{version}} está disponible. La actualización automática no es compatible con su tipo de instalación. Descargue la nueva versión desde el sitio web.',
    Langue: 'Idioma',
    'Le chargement des anciens messages a échoué.': 'No se pudieron cargar los mensajes antiguos.',
    'Connexion indisponible': 'Conexión no disponible',
    'Impossible de contacter le serveur de mise à jour. Vérifiez votre connexion, puis réessayez.':
        'No se pudo contactar con el servidor de actualizaciones. Compruebe su conexión e inténtelo de nuevo.',
    'Rechercher une conversation': 'Buscar conversaciones',
    'La recherche de conversations a échoué.': 'No se pudieron buscar las conversaciones.',
    "L'arrêt de la génération a échoué.": 'No se pudo detener la generación.',
    "L'envoi du message a échoué.": 'No se pudo enviar el mensaje.',
    'La création de la conversation a échoué.': 'No se pudo crear la conversación.',
    'Le message est trop long. Raccourcissez-le puis réessayez.':
        'El mensaje es demasiado largo. Acórtalo e inténtalo de nuevo.',
    'Le chargement de la conversation a échoué.': 'No se pudo cargar la conversación.',
    'Le chargement des anciennes conversations a échoué.':
        'No se pudieron cargar las conversaciones antiguas.',
    'Le chargement des conversations a échoué.': 'No se pudieron cargar las conversaciones.',
    'Le rafraîchissement des conversations a échoué.':
        'No se pudieron actualizar las conversaciones.',
    'Non défini': 'No definido',
    'Notes et sujets': 'Notas y temas',
    'Télécharger depuis le site': 'Descargar desde el sitio web',

    // ── wmb:// reference modal ──
    'Référence introuvable': 'Referencia no encontrada',
    Références: 'Referencias',
    'Chargement de la référence…': 'Cargando referencia…',
    'Paragraphe {{n}}': 'Párrafo {{n}}',
    Sermon: 'Sermón',
    'Document personnalisé': 'Documento personalizado',
};

export default es;
