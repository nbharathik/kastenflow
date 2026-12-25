import { Modal } from "../../ui/Modal";
import { closeVaultSwitch } from "./switch";
import { VaultChooser } from "./VaultChooser";

/** "Switch vault" over the open one, which stays as it is until another is chosen. */
export default function SwitchVault() {
  return (
    <Modal label="Switch vault" onClose={closeVaultSwitch} className="kasten-switch-vault">
      <VaultChooser onCancel={closeVaultSwitch} />
    </Modal>
  );
}
