# Texto a voz y voces

<p class="lead">Wmb Table puede leer el texto en voz alta cuando usted quiere escuchar una predicación, un capítulo bíblico o un documento personal.</p>

## Para qué sirve

La lectura en audio es útil para:

- escuchar una predicación
- escuchar un capítulo bíblico
- escuchar un capítulo de un libro
- escuchar un documento personal
- seguir el texto mientras se lee

Es especialmente importante cuando una predicación no tiene audio propio.

## Dónde abrirla

1. Abra `Configuración`
2. Haga clic en `Texto a voz`

<DocScreenshot src="/screenshots/es/es-settings-tts-tab.png" alt="Pestaña Texto a voz" width="748" height="1705" />

## Proveedores disponibles

La aplicación puede usar:

- voces del sistema
- Sherpa-ONNX TTS
- Edge TTS (Microsoft)
- Cartesia TTS
- ElevenLabs TTS
- OpenAI TTS
- Servidor compatible con OpenAI: su propio servidor de voz, por ejemplo autoalojado (Pocket TTS, Kokoro, Speaches…). Indique su dirección, por ejemplo `http://localhost:8000/v1`, y una clave API solo si el servidor la pide. Su clave de OpenAI nunca se envía a este servidor.

Con Sherpa-ONNX TTS, antes de leer, la aplicación escribe con letras los números, fechas, horas, porcentajes y abreviaturas comunes: estas voces dicen «veinticinco de julio» para «25 de julio». Funciona en español, francés, inglés, alemán, italiano, portugués y neerlandés, y en parte en suajili, amárico, hausa, yoruba y tigriña. Las voces más débiles ya no se proponen cuando existe una voz mejor para el mismo idioma. Una voz ya instalada sigue disponible y se puede borrar; aparece como `No recomendada`.

`Edge TTS (Microsoft)` ya está disponible y es útil si usted quiere muchas voces y muchos idiomas sin crear una cuenta.

Para los proveedores de pago, puede obtener una clave API en:

- Cartesia: [play.cartesia.ai/keys](https://play.cartesia.ai/keys)
- ElevenLabs: [elevenlabs.io/app/developers/api-keys](https://elevenlabs.io/app/developers/api-keys)
- OpenAI: [platform.openai.com/api-keys](https://platform.openai.com/api-keys)

<DocScreenshot src="/screenshots/es/es-settings-tts-provider-list.png" alt="Lista de proveedores de audio" width="748" height="423" />

## Lectura mejorada

Estos ajustes hacen la lectura más natural y práctica.

### Leer la introducción

Antes de leer el contenido, la aplicación anuncia el título del documento. Para una predicación, puede decir la fecha y el lugar. Para un capítulo bíblico, dice el nombre del libro y el número del capítulo.

Puede desactivar esta opción si prefiere ir directamente al texto.

### Anunciar los números

La aplicación puede decir el número del versículo o del párrafo antes de leerlo. Por ejemplo: « Versículo 5 », luego el contenido.

Esto es útil para seguir la lectura sin mirar la pantalla.

### Leer todo el libro (Biblia)

Cuando escucha un capítulo bíblico, la aplicación puede pasar automáticamente al siguiente capítulo cuando termina la lectura. Continúa hasta el último capítulo del libro.

Este ajuste solo se aplica a la Biblia.

### Desplazamiento automático

Durante la lectura, la página se desplaza para mantener visible el texto que se está leyendo.

Si prefiere desplazarse usted mismo, puede desactivar esta opción.

## Dónde funciona

La lectura en voz alta se puede usar para:

- predicaciones
- capítulos bíblicos
- documentos personales

## Ver también

- [Usar la vista de lectura](/es/guide/document-view)
- [Usar la Biblia](/es/guide/bible)
- [Leer predicaciones](/es/guide/sermons)
