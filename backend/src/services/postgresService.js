import { Pool } from 'pg'
import { config } from '../config/index.js'
import datosSemilla from '../data/db.json' with { type: 'json' }

function esValorDeEjemplo(databaseUrl) {
  const valor = String(databaseUrl || '').trim().toLowerCase()
  return (
    !valor ||
    valor === 'database_url' ||
    valor.includes('usuario:contrasena@host') ||
    valor.includes('user:password@host') ||
    valor.includes('postgres://host/') ||
    valor.includes('postgresql://host/')
  )
}

function crearConfiguracionPool(databaseUrl, enProduccion) {
  const valor = String(databaseUrl || '').trim()

  if (esValorDeEjemplo(valor)) {
    throw new Error(
      'DATABASE_URL no est? configurada correctamente. En Render: PostgreSQL > Connections > copia "Internal Database URL" y p?gala en la variable de entorno DATABASE_URL del Web Service. No uses el ejemplo de .env.example.'
    )
  }

  let url
  try {
    url = new URL(valor)
  } catch {
    throw new Error(
      'DATABASE_URL no es una URL v?lida. Debe verse como postgresql://usuario:contrase?a@dpg-xxxxx-a/base. En Render copia "Internal Database URL" desde PostgreSQL > Connections.'
    )
  }

  if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') {
    throw new Error('DATABASE_URL debe empezar con postgres:// o postgresql://.')
  }

  const hostname = url.hostname.trim()
  const usuario = decodeURIComponent(url.username)
  const contrasena = decodeURIComponent(url.password)
  const base = decodeURIComponent(
    url.pathname.replace(/^\/+/, '').split('/')[0] || ''
  )
  const sslmode = (url.searchParams.get('sslmode') || '').toLowerCase()

  if (!hostname || hostname.startsWith('/')) {
    throw new Error(
      'DATABASE_URL no tiene un host TCP v?lido. En Render usa la "Internal Database URL" de PostgreSQL > Connections (host tipo dpg-xxxxx-a).'
    )
  }

  if (hostname === 'host' || hostname.includes('host.example') || hostname === 'tu-host') {
    throw new Error(
      'DATABASE_URL tiene un host de ejemplo. En Render: PostgreSQL > Connections > copia "Internal Database URL".'
    )
  }

  if (usuario === 'usuario' && contrasena === 'contrasena') {
    throw new Error(
      'DATABASE_URL todav?a tiene credenciales de ejemplo. En Render: PostgreSQL > Connections > copia "Internal Database URL".'
    )
  }

  if (!usuario || !base) {
    throw new Error('DATABASE_URL debe incluir usuario y nombre de base.')
  }

  const usaSsl =
    sslmode === 'require' ||
    sslmode === 'no-verify' ||
    sslmode === 'prefer' ||
    (enProduccion && hostname.endsWith('.render.com'))

  return {
    host: hostname,
    port: Number(url.port) || 5432,
    user: usuario,
    password: contrasena,
    database: base,
    max: 1,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 5000,
    ssl: usaSsl ? { rejectUnauthorized: false } : false,
  }
}

const pool = config.databaseUrl
  ? new Pool(crearConfiguracionPool(config.databaseUrl, config.enProduccion))
  : null

let inicializacionEnCurso
let ultimaLimpiezaLimites = 0

export function usaPostgres() {
  return pool !== null
}

export async function inicializarPostgres(datosIniciales = datosSemilla) {
  if (!pool) {
    return
  }

  if (!inicializacionEnCurso) {
    inicializacionEnCurso = inicializarTablas(datosIniciales).catch((error) => {
      inicializacionEnCurso = null
      throw error
    })
  }

  await inicializacionEnCurso
}

async function inicializarTablas(datosIniciales) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS hairsaloon_estado (
      clave SMALLINT PRIMARY KEY CHECK (clave = 1),
      datos JSONB NOT NULL
    )
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS hairsaloon_sesiones_revocadas (
      identificador TEXT PRIMARY KEY,
      vence_en BIGINT NOT NULL
    )
  `)
  await pool.query(`
    CREATE INDEX IF NOT EXISTS hairsaloon_sesiones_vence_idx
    ON hairsaloon_sesiones_revocadas (vence_en)
  `)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS hairsaloon_limites_solicitudes (
      tipo TEXT NOT NULL,
      ip TEXT NOT NULL,
      cantidad INTEGER NOT NULL,
      vence_en TIMESTAMPTZ NOT NULL,
      PRIMARY KEY (tipo, ip)
    )
  `)
  await pool.query(
    `INSERT INTO hairsaloon_estado (clave, datos)
     VALUES (1, $1::jsonb)
     ON CONFLICT (clave) DO NOTHING`,
    [JSON.stringify(datosIniciales)]
  )
}

export async function leerEstadoPostgres(datosIniciales) {
  await inicializarPostgres(datosIniciales)
  const resultado = await pool.query(
    'SELECT datos FROM hairsaloon_estado WHERE clave = 1'
  )
  return resultado.rows[0].datos
}

export async function actualizarEstadoPostgres(datosIniciales, operacion) {
  await inicializarPostgres(datosIniciales)
  const conexion = await pool.connect()

  try {
    await conexion.query('BEGIN')
    const resultado = await conexion.query(
      'SELECT datos FROM hairsaloon_estado WHERE clave = 1 FOR UPDATE'
    )
    const base = resultado.rows[0].datos
    const valor = await operacion(base)
    await conexion.query(
      'UPDATE hairsaloon_estado SET datos = $1::jsonb WHERE clave = 1',
      [JSON.stringify(base)]
    )
    await conexion.query('COMMIT')
    return valor
  } catch (error) {
    await conexion.query('ROLLBACK')
    throw error
  } finally {
    conexion.release()
  }
}

export async function sesionEstaRevocada(identificador, venceEn) {
  if (!pool) {
    return false
  }

  await inicializarPostgres()
  const resultado = await pool.query(
    `SELECT EXISTS (
       SELECT 1
       FROM hairsaloon_sesiones_revocadas
       WHERE identificador = $1 AND vence_en > $2
     ) AS revocada`,
    [identificador, venceEn]
  )
  return resultado.rows[0].revocada
}

export async function revocarSesionPostgres(identificador, venceEn, maximo) {
  if (!pool) {
    return null
  }

  await inicializarPostgres()
  const conexion = await pool.connect()

  try {
    await conexion.query('BEGIN')
    await conexion.query(
      'DELETE FROM hairsaloon_sesiones_revocadas WHERE vence_en <= $1',
      [Math.floor(Date.now() / 1000)]
    )
    const cantidad = await conexion.query(
      'SELECT COUNT(*)::INTEGER AS cantidad FROM hairsaloon_sesiones_revocadas'
    )

    if (cantidad.rows[0].cantidad >= maximo) {
      await conexion.query('ROLLBACK')
      return false
    }

    await conexion.query(
      `INSERT INTO hairsaloon_sesiones_revocadas (identificador, vence_en)
       VALUES ($1, $2)
       ON CONFLICT (identificador) DO UPDATE SET vence_en = EXCLUDED.vence_en`,
      [identificador, venceEn]
    )
    await conexion.query('COMMIT')
    return true
  } catch (error) {
    await conexion.query('ROLLBACK')
    throw error
  } finally {
    conexion.release()
  }
}

export async function consumirLimitePostgres({
  tipo,
  ip,
  maximo,
  ventanaMs,
}) {
  if (!pool) {
    return null
  }

  await inicializarPostgres()
  const ahora = Date.now()
  if (ahora - ultimaLimpiezaLimites >= 60000) {
    await pool.query(
      'DELETE FROM hairsaloon_limites_solicitudes WHERE vence_en <= NOW()'
    )
    ultimaLimpiezaLimites = ahora
  }

  const resultado = await pool.query(
    `INSERT INTO hairsaloon_limites_solicitudes
       (tipo, ip, cantidad, vence_en)
     VALUES ($1, $2, 1, NOW() + ($3 * INTERVAL '1 millisecond'))
     ON CONFLICT (tipo, ip) DO UPDATE SET
       cantidad = CASE
         WHEN hairsaloon_limites_solicitudes.vence_en <= NOW() THEN 1
         ELSE LEAST(hairsaloon_limites_solicitudes.cantidad + 1, $4)
       END,
       vence_en = CASE
         WHEN hairsaloon_limites_solicitudes.vence_en <= NOW()
           THEN NOW() + ($3 * INTERVAL '1 millisecond')
         ELSE hairsaloon_limites_solicitudes.vence_en
       END
     RETURNING cantidad, vence_en`,
    [tipo, ip, ventanaMs, maximo + 1]
  )
  const registro = resultado.rows[0]

  return {
    permitido: registro.cantidad <= maximo,
    segundosRestantes: Math.max(
      1,
      Math.ceil((registro.vence_en.getTime() - ahora) / 1000)
    ),
  }
}
