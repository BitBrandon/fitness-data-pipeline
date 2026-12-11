# Seguridad de la Guarida

Qué protege la app hoy y qué hacer si algo va mal.

## Qué hay
- **Contraseñas** guardadas con scrypt (nunca en claro). `JWT_SECRET_KEY` obligatorio: sin una clave larga, el servidor no arranca.
- **Todas las rutas** de datos piden sesión (token). `/health` es lo único público.
- **Freno a las contraseñas erróneas**: 5 fallos desde la misma dirección con el mismo usuario bloquean ese par 5 min; el siguiente bloqueo, 10, luego 20, 40… hasta 24 h. Otro freno cuenta los fallos de una dirección con cualquier usuario (20 → 15 min). Un acierto borra la cuenta. Se guarda en la base de datos: reiniciar el servidor no desbloquea.
  - Desbloquear a mano: `venv\Scripts\python.exe -m scripts.unlock_login`.
- **Cambiar la contraseña**: Ajustes → Seguridad (pide la actual, mínimo 10 caracteres). Al cambiarla, **las sesiones abiertas en otros dispositivos dejan de valer** (hay que volver a entrar). Por línea de comandos: `python -m scripts.create_user <usuario>` (también cierra las demás sesiones).
- **Acceso desde fuera de casa**: solo por Tailscale (`tailscale serve`, nada expuesto a internet). Las sesiones duran 7 días.
- **Copias**: `scripts/backup_db.py` guarda copias en otro disco (no cifradas: protege contra fallos, no contra robo del PC).

## Límites y cosas que conviene saber
- Los bloqueos se cuentan por dirección: detrás del proxy de Tailscale/Next se usa `X-Forwarded-For`; si algún día no llegara, el bloqueo sería por usuario para todos (un intruso en tu red podría bloquearte unos minutos; el script de arriba lo arregla).
- El servidor corre en modo desarrollo (`npm run dev`): vale en casa; en el servidor definitivo, `next build` + `next start`.
- Las reglas de firewall de Windows de la app están en perfil «Cualquiera»: si el PC se conecta a una wifi pública, esos puertos quedan abiertos en esa red. Mejor limitarlas a la red privada (Set-NetFirewallRule -DisplayName "Monster Fit*" -Profile Private, como administrador).
- `.env` (claves) está fuera de git, pero la carpeta del proyecto está dentro de OneDrive, así que se sincroniza con la nube de Microsoft. Valorar moverlo con `MONSTERFIT_ENV` o excluir el archivo de OneDrive.
- Si alguna clave se ha pegado en un chat o aparecido en un archivo público, revócala y crea otra (GitHub, Groq, Google).
