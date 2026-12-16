import type { FastifyRequest } from 'fastify';
import { getSetting, type DB } from './db/index.js';

import { ca } from './locales/ca.js';
import { gl } from './locales/gl.js';
import { fr } from './locales/fr.js';
import { de } from './locales/de.js';
import { it } from './locales/it.js';
import { pt } from './locales/pt.js';
import { pl } from './locales/pl.js';
import { cs } from './locales/cs.js';
import { ru } from './locales/ru.js';
import { nl } from './locales/nl.js';
import { ja } from './locales/ja.js';
import { ko } from './locales/ko.js';
import { zh } from './locales/zh.js';
import { zhTW } from './locales/zhTW.js';

export const languages = ['es', 'eu', 'en', 'ca', 'gl', 'fr', 'de', 'it', 'pt', 'pl', 'cs', 'ru', 'nl', 'ja', 'ko', 'zh', 'zh-TW'] as const;
export type Lang = (typeof languages)[number];

const es = {
  collection_not_found: 'Colección {id} no encontrada',
  ai_config_invalid: 'Configuración no válida de la colección de IA: {reason}',
  ai_provider_unknown: 'Servicio de IA desconocido: {provider}',
  immich_not_configured: 'Immich no está configurado',
  canvas_not_found: 'Canvas {id} no encontrado',
  pause_invalid: 'Elige un final de la pausa en el futuro, como mucho dentro de un año',
  schedule_conflict: 'Otra programación de este Canvas ({name}) ya cambia a las {time}',
  invalid_location: 'La ubicación no es válida: indica una latitud entre -90 y 90 y una longitud entre -180 y 180',
  assignment_not_found: 'Programación {id} no encontrada',
  weather_provider_unknown: 'Servicio del tiempo desconocido: {provider}',
  weather_label_range: 'mín. {low}°, máx. {high}°',
  weather_label_rain: '{n} % lluvia',
  weather_label_tomorrow: 'Mañana',
  weather_label_on: '{day}: {weather}',
  playlist_empty: 'La playlist «{name}» no tiene imágenes',
  image_not_found: 'Imagen {id} no encontrada',
  unsupported_image: '{name}: formato de imagen no soportado',
  original_missing: 'Archivo original no disponible',
  immich_fetch_failed: 'No se pudo obtener la imagen {id} de Immich',
  cron_fields: 'La expresión cron debe tener 5 campos: minuto hora día mes día-de-la-semana',
  cron_invalid: 'Expresión cron no válida: {detail}',
  time_invalid: 'Hora no válida (HH:MM)',
  interval_invalid: 'Intervalo no válido',
  days_invalid: 'Número de días no válido',
  weeks_invalid: 'Número de semanas no válido',
  weekday_invalid: 'Día de la semana no válido',
  monthday_invalid: 'Día del mes no válido (1–28)',
  cron_never: 'La expresión cron nunca se ejecuta',
  cron_too_frequent: 'El cambio mínimo es cada hora: la expresión cron se ejecuta más a menudo',
  schedule_invalid: 'Tipo de programación no válido',
  host_missing: 'Falta la IP del Canvas',
  unknown_action: 'Acción desconocida',
  play_target_missing: 'Indica galería, imagen o playlist',
  public_url_missing: 'Configura la URL pública del Hub (Ajustes) para el modo pull',
  public_url_localhost: 'La URL pública no puede ser localhost: el Canvas debe poder alcanzarla',
  no_photos_selected: 'Sin fotos seleccionadas',
  bad_hash: 'Hash no válido',
  crop_invalid: 'Recorte no válido',
  render_not_found: 'Render no encontrado',
  name_missing: 'Falta el nombre',
  collection_type_invalid: 'Tipo de colección no válido',
  source_not_found: 'Fuente no encontrada',
  source_disabled: 'La fuente está desactivada (Ajustes > Fuentes de fotos)',
  enabled_missing: 'Falta indicar si la fuente está activada',
  source_cannot_browse: 'Esta fuente no tiene fotos que explorar',
  uploads_disabled: 'La subida de fotos está desactivada',
  manual_only: 'Solo se pueden añadir fotos a colecciones manuales',
  canvas_offline: 'El Canvas no responde (¿está dormido?)',
  not_authenticated: 'No autenticado',
  already_setup: 'Ya está configurado',
  canvas_already_added: 'Este Canvas ya está añadido como «{name}»',
  password_min: 'Mínimo 6 caracteres',
  alert_threshold_invalid: "El umbral debe estar entre 5 y 50",
  alert_webhook_invalid: "La dirección del webhook debe empezar por http:// o https://",
  push_subscription_invalid: "Suscripción push no válida",
  wrong_password: 'Contraseña incorrecta',
  wrong_current_password: 'La contraseña actual es incorrecta',
  forbidden: 'No tienes permiso para hacer esto',
  wrong_credentials: 'Usuario o contraseña incorrectos',
  username_invalid: 'Usuario no válido (hasta 32 letras, números, . _ -)',
  username_taken: 'Ese nombre de usuario ya existe',
  user_not_found: 'Usuario no encontrado',
  role_invalid: 'Rol no válido',
  last_admin: 'Tiene que quedar al menos un administrador',
  invite_invalid: 'La invitación no es válida o ha caducado',
  passkey_expired: 'La operación con la passkey ha caducado; inténtalo de nuevo',
  passkey_failed: 'No se pudo verificar la passkey',
  passkey_no_account: 'Con la autenticación desactivada no hay cuenta a la que añadir passkeys',
  welcome_scan: 'Escanea para abrir el Hub',
  welcome_configure: 'Configura la URL pública del Hub en Ajustes para mostrar aquí un código QR.',
  memory_year_ago: 'Un día como hoy hace 1 año',
  memory_years_ago: 'Un día como hoy hace {n} años',
  virtual_frame_name: 'Marco virtual',
  kiosk_not_paired: "Esta pantalla no está emparejada. En el hub, abre este Canvas, Conexión → Emparejar pantalla, y recarga esta página.",
  ble_no_mac: 'No se conoce la dirección Bluetooth de este Canvas',
  ble_mac_invalid: 'Dirección Bluetooth no válida (AA:BB:CC:DD:EE:FF)',
  diagonal_invalid: 'El tamaño debe estar entre 4 y 60 pulgadas',
  resolution_reported: 'El dispositivo informa de su resolución: no se puede cambiar aquí',
  resolution_fixed: 'La resolución de este marco depende de su modelo: elige su tamaño',
  resolution_invalid: 'La resolución debe estar entre 100 y 4096 píxeles por lado',
  size_unsupported: 'Este marco solo existe en {sizes}',
  ble_unavailable: 'El Bluetooth del Hub no está disponible',
  ble_wake_failed: 'No se pudo despertar por Bluetooth: {detail}',
  ble_woke_no_reply: 'Se envió la señal por Bluetooth, pero el Canvas no respondió por Wi-Fi',
  wake_unsupported: 'Este marco no se puede despertar desde el Hub: se despierta solo según su programación',
  unsupported_for_kind: 'Este tipo de marco no admite esta acción',
  unknown_kind: 'Tipo de marco desconocido',
  canvas_order_invalid: 'El orden debe incluir cada Canvas una sola vez',
  switchbot_not_configured: 'Faltan el token, el secret o el dispositivo de SwitchBot',
  switchbot_album_full: 'El álbum del marco SwitchBot está lleno y no se ha podido liberar espacio: borra alguna foto desde la app de SwitchBot',
  trmnl_mac_missing: 'Falta la dirección MAC del dispositivo TRMNL',
  service_unreachable: 'No se pudo conectar con {service}',
  service_timeout: '{service} no respondió a tiempo',
  service_auth: '{service} rechazó la clave o el inicio de sesión',
  service_not_found: '{service} no encontró lo que se pedía',
  service_http: '{service} respondió con un error ({status})',
  service_bad_answer: '{service} dio una respuesta inesperada',
  battery_low_title: 'Batería baja: {name}',
  battery_low_body: '{name} está al {level} %. Dejará de actualizarse cuando se agote.',
  alert_test_title: 'Notificación de prueba de eink-hub',
  alert_test_body: 'Las notificaciones de tu hub funcionan.',
  service_limit: 'Se ha agotado el límite de llamadas de {service}',
  weather_key_required: '{service} necesita una clave de API (Ajustes > El tiempo)',
  apod_rate_limited: 'NASA ha agotado el límite de su clave de prueba: añade tu propia clave gratuita en Ajustes > Fuentes de fotos',
  apod_config_invalid: 'Ajustes no válidos de la colección de la imagen del día',
  unsplash_rate_limited: "Unsplash ha agotado las peticiones de esta hora de tu clave: vuelve a probar en una hora",
  unsplash_config_invalid: "Ajustes no válidos de la colección de Unsplash",
  unsplash_no_key: "Falta la clave de acceso de Unsplash: añádela en Ajustes > Fuentes de fotos",
  unsplash_credit: "Foto de {name} en Unsplash",
  unsplash_topic_not_found: "La API de Unsplash no tiene el tema «{name}». Prueba otro tema o una búsqueda",
  unsplash_no_photos: "Unsplash no tiene ninguna imagen de «{name}» con la orientación elegida. Prueba otra orientación, otro tema o una búsqueda",
  unsplash_collection_not_found: "Unsplash no tiene la colección «{name}»",
  gphotos_config_invalid: "Ese enlace no es el de un álbum compartido de Google Photos (photos.app.goo.gl/… o photos.google.com/share/…)",
  gphotos_no_photos: "No hay fotos en la página del álbum compartido. Comprueba que el enlace es público (cualquiera con el enlace) y que el álbum no está vacío; si lo es, puede que Google haya cambiado su página",
  commons_config_invalid: 'Ajustes no válidos de la colección de la imagen del día de Wikimedia Commons',
  weather_no_forecast: 'El servicio del tiempo no tiene previsión para ese momento',
  weather_unavailable: 'No se pudo consultar el tiempo',
  owm_onecall_refused: 'OpenWeatherMap rechazó la clave: necesita la suscripción a One Call API',
  ai_not_configured: 'Aún no hay ningún servicio de imágenes IA configurado (Ajustes > Fuentes de fotos)',
  ai_no_location: 'El prompt usa el lugar o el tiempo, pero no hay ubicación (Ajustes > Ubicación)',
  weather_no_location: 'No hay ubicación para el informe del tiempo (Ajustes > Ubicación)',
  ai_prompt_required: 'Falta el prompt',
  ai_feed_required: 'Falta la dirección del feed (http o https)',
  ai_prompt_empty: 'El prompt ha quedado vacío',
  ai_feed_empty: 'El feed no tiene ningún elemento',
  ai_no_image: 'El servicio de imágenes no devolvió ninguna imagen',
  ai_url_missing: 'Falta la dirección del servicio de IA',
  comfy_workflow_invalid: 'El workflow de ComfyUI no es un JSON válido',
  comfy_failed: 'ComfyUI no pudo ejecutar el workflow',
};

export type MsgKey = keyof typeof es;

/** A catalogue: every key of `es`, plus the extra plural forms Slavic languages need for "{n} years ago". */
export type Catalogue = Record<MsgKey, string> &
  Partial<Record<'memory_years_ago_one' | 'memory_years_ago_few' | 'memory_years_ago_many', string>>;

const eu: Catalogue = {
  collection_not_found: 'Ez da {id} bilduma aurkitu',
  ai_config_invalid: 'IA bildumaren ezarpenak baliogabeak dira: {reason}',
  ai_provider_unknown: 'IA zerbitzu ezezaguna: {provider}',
  immich_not_configured: 'Immich ez dago konfiguratuta',
  canvas_not_found: 'Ez da {id} Canvasa aurkitu',
  pause_invalid: 'Aukeratu etenaldiaren amaiera etorkizunean, gehienez urtebete barru',
  schedule_conflict: 'Canvas honen beste programazio batek ({name}) ordu berean aldatzen du: {time}',
  invalid_location: 'Kokapena ez da baliozkoa: adierazi -90 eta 90 arteko latitudea eta -180 eta 180 arteko longitudea',
  assignment_not_found: 'Ez da {id} programazioa aurkitu',
  weather_provider_unknown: 'Eguraldi-iturri ezezaguna: {provider}',
  weather_label_range: 'min. {low}°, max. {high}°',
  weather_label_rain: '%{n} euria',
  weather_label_tomorrow: 'Bihar',
  weather_label_on: '{day}: {weather}',
  playlist_empty: '«{name}» zerrendak ez du irudirik',
  image_not_found: 'Ez da {id} irudia aurkitu',
  unsupported_image: '{name}: irudi-formatu hau ez da onartzen',
  original_missing: 'Jatorrizko fitxategia ez dago eskuragarri',
  immich_fetch_failed: 'Ezin izan da {id} irudia Immich-etik lortu',
  cron_fields: 'Cron adierazpenak 5 eremu izan behar ditu: minutua ordua eguna hilabetea asteko-eguna',
  cron_invalid: 'Cron adierazpen baliogabea: {detail}',
  time_invalid: 'Ordu baliogabea (HH:MM)',
  interval_invalid: 'Tarte baliogabea',
  days_invalid: 'Egun kopuru baliogabea',
  weeks_invalid: 'Aste kopuru baliogabea',
  weekday_invalid: 'Asteko egun baliogabea',
  monthday_invalid: 'Hileko egun baliogabea (1–28)',
  cron_never: 'Cron adierazpena ez da inoiz exekutatzen',
  cron_too_frequent: 'Gehienez orduro alda daiteke: cron adierazpena maizago exekutatzen da',
  schedule_invalid: 'Programazio mota baliogabea',
  host_missing: 'Canvasaren IPa falta da',
  unknown_action: 'Ekintza ezezaguna',
  play_target_missing: 'Adierazi galeria, irudia edo erreprodukzio-zerrenda',
  public_url_missing: 'Konfiguratu Hub-aren URL publikoa (Ezarpenak) pull modurako',
  public_url_localhost: 'URL publikoa ezin da localhost izan: Canvasak bertara iritsi behar du',
  no_photos_selected: 'Ez dago argazkirik hautatuta',
  bad_hash: 'Hash baliogabea',
  crop_invalid: 'Mozketa baliogabea',
  render_not_found: 'Ez da irudia aurkitu',
  name_missing: 'Izena falta da',
  collection_type_invalid: 'Bilduma mota baliogabea',
  source_not_found: 'Ez da iturria aurkitu',
  source_disabled: 'Iturria desgaituta dago (Ezarpenak > Argazki iturriak)',
  enabled_missing: 'Iturria gaituta dagoen ala ez adierazi behar da',
  source_cannot_browse: 'Iturri honek ez du arakatzeko argazkirik',
  uploads_disabled: 'Argazkiak igotzea desgaituta dago',
  manual_only: 'Eskuzko bildumetan bakarrik gehi daitezke argazkiak',
  canvas_offline: 'Canvasak ez du erantzuten (lo al dago?)',
  not_authenticated: 'Ez zaude saioa hasita',
  already_setup: 'Dagoeneko konfiguratuta dago',
  canvas_already_added: 'Canvas hau «{name}» izenarekin gehituta dago jada',
  password_min: 'Gutxienez 6 karaktere',
  alert_threshold_invalid: "Atalasea 5 eta 50 artekoa izan behar da",
  alert_webhook_invalid: "Webhook-aren helbideak http:// edo https:// hasi behar du",
  push_subscription_invalid: "Push harpidetza baliogabea",
  wrong_password: 'Pasahitz okerra',
  wrong_current_password: 'Uneko pasahitza okerra da',
  forbidden: 'Ez duzu hau egiteko baimenik',
  wrong_credentials: 'Erabiltzaile edo pasahitz okerra',
  username_invalid: 'Erabiltzaile-izen baliogabea (gehienez 32 letra, zenbaki, . _ -)',
  username_taken: 'Erabiltzaile-izen hori badago jada',
  user_not_found: 'Ez da erabiltzailea aurkitu',
  role_invalid: 'Rol baliogabea',
  last_admin: 'Gutxienez administratzaile batek geratu behar du',
  invite_invalid: 'Gonbidapena ez da baliozkoa edo iraungi da',
  passkey_expired: 'Passkey eragiketa iraungi da; saiatu berriro',
  passkey_failed: 'Ezin izan da passkey-a egiaztatu',
  passkey_no_account: 'Autentifikazioa desgaituta, ez dago passkey-ak gehitzeko konturik',
  welcome_scan: 'Eskaneatu Hub-a irekitzeko',
  welcome_configure: 'Konfiguratu Hub-aren URL publikoa Ezarpenetan, hemen QR kode bat erakusteko.',
  memory_year_ago: 'Duela urte bat, gaur bezalako egun batean',
  memory_years_ago: 'Duela {n} urte, gaur bezalako egun batean',
  virtual_frame_name: 'Marko birtuala',
  kiosk_not_paired: "Pantaila hau ez dago parekatuta. Hubean, ireki Canvas hau, Konexioa → Parekatu pantaila, eta kargatu orri hau berriro.",
  ble_no_mac: 'Ez da ezagutzen Canvas honen Bluetooth helbidea',
  ble_mac_invalid: 'Bluetooth helbide baliogabea (AA:BB:CC:DD:EE:FF)',
  diagonal_invalid: 'Tamainak 4 eta 60 hazbete artean egon behar du',
  resolution_reported: 'Gailuak bere bereizmena jakinarazten du: ezin da hemen aldatu',
  resolution_fixed: 'Marko honen bereizmena bere modeloaren araberakoa da: aukeratu bere tamaina',
  resolution_invalid: 'Bereizmenak 100 eta 4096 pixel artean egon behar du alde bakoitzeko',
  size_unsupported: 'Marko hau {sizes} tamainetan bakarrik dago',
  ble_unavailable: 'Hub-aren Bluetootha ez dago eskuragarri',
  ble_wake_failed: 'Ezin izan da Bluetooth bidez esnatu: {detail}',
  ble_woke_no_reply: 'Bluetooth seinalea bidali da, baina Canvasak ez du Wi-Fi bidez erantzun',
  wake_unsupported: 'Marko hau ezin da Hub-etik esnatu: bere kabuz esnatzen da bere programazioaren arabera',
  unsupported_for_kind: 'Marko mota honek ez du ekintza hau onartzen',
  unknown_kind: 'Marko mota ezezaguna',
  canvas_order_invalid: 'Ordenak Canvas bakoitza behin bakarrik izan behar du',
  switchbot_not_configured: 'SwitchBot-en tokena, secreta edo gailua falta dira',
  switchbot_album_full: 'SwitchBot markoaren albuma beteta dago eta ezin izan da lekurik egin: ezabatu argazkiren bat SwitchBot aplikaziotik',
  trmnl_mac_missing: 'TRMNL gailuaren MAC helbidea falta da',
  service_unreachable: 'Ezin izan da {service}(e)ra konektatu',
  service_timeout: '{service}(e)k ez du garaiz erantzun',
  service_auth: '{service}(e)k gakoa edo saio-hasiera baztertu du',
  service_not_found: '{service}(e)k ez du eskatutakoa aurkitu',
  service_http: '{service}(e)k errore batekin erantzun du ({status})',
  service_bad_answer: '{service}(e)k ustekabeko erantzuna eman du',
  battery_low_title: 'Bateria baxua: {name}',
  battery_low_body: '{name} %{level}ean dago. Agortzen denean eguneratzeari utziko dio.',
  alert_test_title: 'eink-hub-en probako jakinarazpena',
  alert_test_body: 'Zure hubaren jakinarazpenek ondo funtzionatzen dute.',
  service_limit: '{service}(e)ren dei-muga agortu da',
  weather_key_required: '{service}(e)k API gako bat behar du (Ezarpenak > Eguraldia)',
  apod_rate_limited: 'NASAk proba-gakoaren muga agortu du: gehitu zure gako doakoa Ezarpenak > Argazki-iturriak atalean',
  apod_config_invalid: 'Eguneko irudiaren bildumaren ezarpenak baliogabeak dira',
  unsplash_rate_limited: "Unsplash-ek zure gakoaren ordu honetako eskaerak agortu ditu: saiatu berriro ordubete barru",
  unsplash_config_invalid: "Unsplash bildumaren ezarpenak baliogabeak dira",
  unsplash_no_key: "Unsplash-eko sarbide-gakoa falta da: gehitu Ezarpenak > Argazki-iturriak atalean",
  unsplash_credit: "{name}(r)en argazkia Unsplash-en",
  unsplash_topic_not_found: "Unsplash-en APIak ez du «{name}» gaia. Probatu beste gai bat edo bilaketa bat",
  unsplash_no_photos: "Unsplash-ek ez du «{name}»(r)en irudirik aukeratutako orientazioarekin. Probatu beste orientazio bat, beste gai bat edo bilaketa bat",
  unsplash_collection_not_found: "Unsplash-ek ez du «{name}» bilduma",
  gphotos_config_invalid: "Esteka hori ez da Google Photos-eko partekatutako album batena (photos.app.goo.gl/… edo photos.google.com/share/…)",
  gphotos_no_photos: "Ez dago argazkirik partekatutako albumaren orrian. Egiaztatu esteka publikoa dela (esteka duen edonork) eta albuma ez dagoela hutsik; hala bada, baliteke Googlek bere orria aldatu izana",
  commons_config_invalid: 'Wikimedia Commons-en eguneko irudiaren bildumaren ezarpenak baliogabeak dira',
  weather_no_forecast: 'Eguraldi-zerbitzuak ez du une horretarako iragarpenik',
  weather_unavailable: 'Ezin izan da eguraldia kontsultatu',
  owm_onecall_refused: 'OpenWeatherMap-ek gakoa baztertu du: One Call API harpidetza behar du',
  ai_not_configured: 'Oraindik ez dago IA irudi-zerbitzurik konfiguratuta (Ezarpenak > Argazki iturriak)',
  ai_no_location: 'Promptak lekua edo eguraldia erabiltzen du, baina ez dago kokapenik (Ezarpenak > Kokapena)',
  weather_no_location: 'Ez dago kokapenik eguraldi-txostenerako (Ezarpenak > Kokapena)',
  ai_prompt_required: 'Prompta falta da',
  ai_feed_required: 'Feedaren helbidea falta da (http edo https)',
  ai_prompt_empty: 'Prompta hutsik geratu da',
  ai_feed_empty: 'Feedak ez du elementurik',
  ai_no_image: 'Irudi-zerbitzuak ez du irudirik itzuli',
  ai_url_missing: 'IA zerbitzuaren helbidea falta da',
  comfy_workflow_invalid: 'ComfyUI workflow-a ez da baliozko JSON bat',
  comfy_failed: 'ComfyUI-k ezin izan du workflow-a exekutatu',
};

const en: Catalogue = {
  collection_not_found: 'Collection {id} not found',
  ai_config_invalid: 'Invalid AI collection settings: {reason}',
  ai_provider_unknown: 'Unknown AI service: {provider}',
  immich_not_configured: 'Immich is not configured',
  canvas_not_found: 'Canvas {id} not found',
  pause_invalid: 'Pick an end for the pause in the future, at most a year from now',
  schedule_conflict: 'Another schedule of this Canvas ({name}) already changes at {time}',
  invalid_location: 'The location is not valid: give a latitude between -90 and 90 and a longitude between -180 and 180',
  assignment_not_found: 'Schedule {id} not found',
  weather_provider_unknown: 'Unknown weather source: {provider}',
  weather_label_range: 'low {low}°, high {high}°',
  weather_label_rain: '{n}% rain',
  weather_label_tomorrow: 'Tomorrow',
  weather_label_on: '{day}: {weather}',
  playlist_empty: 'The playlist "{name}" has no images',
  image_not_found: 'Image {id} not found',
  unsupported_image: '{name}: unsupported image format',
  original_missing: 'Original file not available',
  immich_fetch_failed: 'Could not fetch image {id} from Immich',
  cron_fields: 'A cron expression needs 5 fields: minute hour day month weekday',
  cron_invalid: 'Invalid cron expression: {detail}',
  time_invalid: 'Invalid time (HH:MM)',
  interval_invalid: 'Invalid interval',
  days_invalid: 'Invalid number of days',
  weeks_invalid: 'Invalid number of weeks',
  weekday_invalid: 'Invalid weekday',
  monthday_invalid: 'Invalid day of month (1–28)',
  cron_never: 'The cron expression never runs',
  cron_too_frequent: 'Changes can be at most hourly: this cron expression runs more often',
  schedule_invalid: 'Invalid schedule type',
  host_missing: 'The Canvas IP is missing',
  unknown_action: 'Unknown action',
  play_target_missing: 'Specify a gallery, image or playlist',
  public_url_missing: 'Set the hub public URL (Settings) to use pull mode',
  public_url_localhost: 'The public URL cannot be localhost: the Canvas must be able to reach it',
  no_photos_selected: 'No photos selected',
  bad_hash: 'Invalid hash',
  crop_invalid: 'Invalid crop',
  render_not_found: 'Render not found',
  name_missing: 'Name is missing',
  collection_type_invalid: 'Invalid collection type',
  source_not_found: 'Source not found',
  source_disabled: 'This source is turned off (Settings > Photo sources)',
  enabled_missing: 'Say whether the source is on or off',
  source_cannot_browse: 'This source has no pictures to browse',
  uploads_disabled: 'Uploading photos is turned off',
  manual_only: 'Photos can only be added to manual collections',
  canvas_offline: 'The Canvas is not responding (asleep?)',
  not_authenticated: 'Not signed in',
  already_setup: 'Already set up',
  canvas_already_added: 'This Canvas is already added as “{name}”',
  password_min: 'At least 6 characters',
  alert_threshold_invalid: "The threshold must be between 5 and 50",
  alert_webhook_invalid: "The webhook address must start with http:// or https://",
  push_subscription_invalid: "Invalid push subscription",
  wrong_password: 'Wrong password',
  wrong_current_password: 'The current password is wrong',
  forbidden: 'You are not allowed to do this',
  wrong_credentials: 'Wrong username or password',
  username_invalid: 'Invalid username (up to 32 letters, digits, . _ -)',
  username_taken: 'That username is already taken',
  user_not_found: 'User not found',
  role_invalid: 'Invalid role',
  last_admin: 'There must be at least one admin left',
  invite_invalid: 'This invite is invalid or has expired',
  passkey_expired: 'The passkey request expired; try again',
  passkey_failed: 'The passkey could not be verified',
  passkey_no_account: 'With authentication disabled there is no account to add passkeys to',
  welcome_scan: 'Scan to open the Hub',
  welcome_configure: 'Set the hub public URL in Settings to show a QR code here.',
  memory_year_ago: 'On this day 1 year ago',
  memory_years_ago: 'On this day {n} years ago',
  virtual_frame_name: 'Virtual frame',
  kiosk_not_paired: "This screen is not paired. In the hub, open this Canvas, then Connection → Pair a screen, and reload this page.",
  ble_no_mac: 'The Bluetooth address of this Canvas is unknown',
  ble_mac_invalid: 'Invalid Bluetooth address (AA:BB:CC:DD:EE:FF)',
  diagonal_invalid: 'Size must be between 4 and 60 inches',
  resolution_reported: 'The device reports its own resolution: it can’t be changed here',
  resolution_fixed: 'This frame’s resolution depends on its model: pick its size',
  resolution_invalid: 'Resolution must be between 100 and 4096 pixels per side',
  size_unsupported: 'This frame only comes in {sizes}',
  ble_unavailable: 'The hub’s Bluetooth is not available',
  ble_wake_failed: 'Could not wake over Bluetooth: {detail}',
  ble_woke_no_reply: 'The Bluetooth wake was sent, but the Canvas did not answer over Wi-Fi',
  wake_unsupported: 'This frame can’t be woken from the hub: it wakes up on its own schedule',
  unsupported_for_kind: 'This kind of frame doesn’t support that',
  unknown_kind: 'Unknown kind of frame',
  canvas_order_invalid: 'The order must list every Canvas exactly once',
  switchbot_not_configured: 'The SwitchBot token, secret or device is missing',
  switchbot_album_full: 'The SwitchBot frame’s album is full and no room could be made: delete some pictures in the SwitchBot app',
  trmnl_mac_missing: 'The TRMNL device’s MAC address is missing',
  service_unreachable: 'Could not connect to {service}',
  service_timeout: '{service} did not answer in time',
  service_auth: '{service} refused the key or the sign-in',
  service_not_found: '{service} could not find what was asked for',
  service_http: '{service} answered with an error ({status})',
  service_bad_answer: '{service} gave an unexpected answer',
  battery_low_title: 'Battery low: {name}',
  battery_low_body: '{name} is at {level} %. It will stop updating when it runs out.',
  alert_test_title: 'eink-hub test notification',
  alert_test_body: 'Notifications from your hub are working.',
  service_limit: 'The call limit of {service} is used up',
  weather_key_required: '{service} needs an API key (Settings > Weather)',
  apod_rate_limited: 'NASA\'s trial key has run out of calls: add your own free key in Settings > Photo sources',
  apod_config_invalid: 'Invalid picture of the day collection settings',
  unsplash_rate_limited: "Unsplash: your key has used up this hour's requests; try again in an hour",
  unsplash_config_invalid: "Invalid Unsplash collection settings",
  unsplash_no_key: "The Unsplash Access Key is missing: add it in Settings > Photo sources",
  unsplash_credit: "Photo by {name} on Unsplash",
  unsplash_topic_not_found: "Unsplash's API has no topic “{name}”. Try another topic or a search",
  unsplash_no_photos: "Unsplash has no pictures of “{name}” in the chosen orientation. Try another orientation, another topic or a search",
  unsplash_collection_not_found: "Unsplash has no collection “{name}”",
  gphotos_config_invalid: "That link is not a shared Google Photos album (photos.app.goo.gl/… or photos.google.com/share/…)",
  gphotos_no_photos: "The shared album page has no photos. Check that the link is public (anyone with the link) and the album is not empty; if it is, Google may have changed its page",
  commons_config_invalid: 'Invalid Wikimedia Commons picture of the day collection settings',
  weather_no_forecast: 'The weather source has no forecast for that time',
  weather_unavailable: 'The weather could not be checked',
  owm_onecall_refused: 'OpenWeatherMap refused the key: it needs the One Call API subscription',
  ai_not_configured: 'No AI image service is set up yet (Settings > Photo sources)',
  ai_no_location: 'The prompt uses the place or the weather, but there is no location (Settings > Location)',
  weather_no_location: 'There is no location for the weather report (Settings > Location)',
  ai_prompt_required: 'A prompt is required',
  ai_feed_required: 'A feed address (http or https) is required',
  ai_prompt_empty: 'The prompt came out empty',
  ai_feed_empty: 'The feed has no items',
  ai_no_image: 'The image service returned no image',
  ai_url_missing: 'The AI service address is missing',
  comfy_workflow_invalid: 'The ComfyUI workflow is not valid JSON',
  comfy_failed: 'ComfyUI could not run the workflow',
};

export const catalogues: Record<Lang, Catalogue> = { es, eu, en, ca, gl, fr, de, it, pt, pl, cs, ru, nl, ja, ko, zh, 'zh-TW': zhTW };

/** BCP 47 locale used for dates in each language. */
export const locales: Record<Lang, string> = {
  es: 'es-ES', eu: 'eu-ES', en: 'en-GB', ca: 'ca-ES', gl: 'gl-ES', fr: 'fr-FR', de: 'de-DE',
  it: 'it-IT', pt: 'pt-PT', pl: 'pl-PL', cs: 'cs-CZ', ru: 'ru-RU', nl: 'nl-NL', ja: 'ja-JP', ko: 'ko-KR',
  zh: 'zh-CN', 'zh-TW': 'zh-TW',
};

export type MsgVars = Record<string, string | number>;

const EU_MONTHS_GENITIVE = [
  'urtarrilaren', 'otsailaren', 'martxoaren', 'apirilaren', 'maiatzaren', 'ekainaren',
  'uztailaren', 'abuztuaren', 'irailaren', 'urriaren', 'azaroaren', 'abenduaren',
];

/**
 * Basque year suffix: "-ko" after a spoken vowel, "-eko" after a consonant
 * (bat, bost, hamar, hamabost, ehun). Basque counts in twenties: 35 = hogeita hamabost.
 */
function basqueYearSuffix(year: number): string {
  const r = year % 100;
  if (r === 0) return year % 1000 === 0 ? 'ko' : 'eko'; // mila / ...ehun
  const u = r % 20;
  if (u === 0) return 'ko'; // hogei, berrogei, hirurogei, laurogei
  return [1, 5, 10, 15].includes(u) ? 'eko' : 'ko';
}

/** "2019ko urriaren 6a" — ICU only offers the generic "2019(e)ko urriaren 6(a)". */
export function basqueDate(d: Date): string {
  const y = d.getUTCFullYear();
  return `${y}${basqueYearSuffix(y)} ${EU_MONTHS_GENITIVE[d.getUTCMonth()]} ${d.getUTCDate()}a`;
}

const interpolate = (msg: string, vars: MsgVars) => msg.replace(/\{(\w+)\}/g, (_, v) => String(vars[v] ?? `{${v}}`));

export function tr(lang: Lang, key: MsgKey, vars: MsgVars = {}): string {
  return interpolate(catalogues[lang][key] ?? en[key], vars);
}

/** "{n} years ago" with the plural form `lang` needs (Russian, Polish and Czech have several). */
export function yearsAgoText(lang: Lang, years: number): string {
  if (years === 1) return tr(lang, 'memory_year_ago');
  const cat = new Intl.PluralRules(locales[lang]).select(years);
  const extra = cat === 'one' ? 'memory_years_ago_one' : cat === 'few' ? 'memory_years_ago_few' : cat === 'many' ? 'memory_years_ago_many' : null;
  const msg = (extra && catalogues[lang][extra]) || tr(lang, 'memory_years_ago');
  return interpolate(msg, { n: years });
}

/** Maps a BCP 47 tag to a supported language; Traditional Chinese regions get zh-TW. */
export function matchLang(tag: string): Lang | null {
  const t = tag.toLowerCase();
  if (t.startsWith('zh')) return /^zh-(tw|hk|mo|hant)/.test(t) ? 'zh-TW' : 'zh';
  const base = t.slice(0, 2);
  return isLang(base) ? base : null;
}

export const isLang = (v: unknown): v is Lang => languages.includes(v as Lang);

/** The hub-wide language (Settings); used for anything shown on the Canvas itself. */
export function hubLang(db: DB): Lang {
  const l = getSetting(db, 'language');
  return isLang(l) ? l : 'en';
}

/** Language for an API response: the UI's explicit choice, else the browser's, else the hub's. */
export function requestLang(req: FastifyRequest, db: DB): Lang {
  const explicit = req.headers['x-hub-lang'];
  if (isLang(explicit)) return explicit;
  const accepted = String(req.headers['accept-language'] ?? '')
    .split(',')
    .map((p) => matchLang(p.split(';')[0].trim()));
  return accepted.find((l): l is Lang => l !== null) ?? hubLang(db);
}
