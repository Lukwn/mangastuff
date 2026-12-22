import { SwitchRow } from '../../components/controls';
import type { PermissionToggles } from './user-utils';

export function PermissionSwitches({
  value,
  onChange,
}: {
  value: PermissionToggles;
  onChange: (value: PermissionToggles) => void;
}) {
  return (
    <div className="space-y-5">
      <SwitchRow
        label="Descargar en el servidor"
        detail="Guardar capítulos en el servidor y borrarlos."
        checked={value.downloads}
        onChange={(downloads) => onChange({ ...value, downloads })}
      />
      <SwitchRow
        label="Instalar y quitar extensiones"
        detail="También añadir y quitar repositorios."
        checked={value.extensions}
        onChange={(extensions) => onChange({ ...value, extensions })}
      />
    </div>
  );
}
