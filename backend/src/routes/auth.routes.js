import { Router } from 'express'
import {
  cerrarSesionController,
  iniciarSesionAdministradorController,
  iniciarSesionClienteController,
  obtenerSesionController,
  registrarAdministradorController,
  registrarClienteController,
} from '../controllers/authController.js'
import {
  permitirRegistroAdministrador,
  requerirAutenticacion,
} from '../middleware/autenticacion.js'
import { capturarErroresAsync } from '../middleware/capturarErroresAsync.js'
import { crearLimitadorSolicitudes } from '../middleware/limitarSolicitudes.js'

const router = Router()
const limitarRegistro = crearLimitadorSolicitudes({
  maximo: 3,
  ventanaMs: 60 * 60 * 1000,
  tipo: 'registro-cliente',
})
const limitarRegistroAdministrador = crearLimitadorSolicitudes({
  maximo: 3,
  ventanaMs: 60 * 60 * 1000,
  tipo: 'registro-administrador',
})
const limitarInicioSesion = crearLimitadorSolicitudes({
  maximo: 10,
  ventanaMs: 15 * 60 * 1000,
  tipo: 'inicio-sesion',
})

router.post('/registro', limitarRegistro, registrarClienteController)
router.post(
  '/admin/registro',
  permitirRegistroAdministrador,
  limitarRegistroAdministrador,
  registrarAdministradorController
)
router.post('/sesion', limitarInicioSesion, iniciarSesionClienteController)
router.post(
  '/admin/sesion',
  limitarInicioSesion,
  iniciarSesionAdministradorController
)
router.get('/sesion', requerirAutenticacion(), obtenerSesionController)
router.delete('/sesion', capturarErroresAsync(cerrarSesionController))

export default router
