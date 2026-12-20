import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";

/**
 * The dialogs that follow a sign-in (Master Doc v7.5).
 * - Welcome (v7.8, v7.10): shown once, after the player's first spell, when they
 *   move on from the card or first press a share button on it. A password is
 *   required unless they already set one in their profile (it saves an email on
 *   every later sign-in); the name and update emails are optional, except that
 *   a share needs a name. A name already chosen is not asked for again.
 * - Set a password: an older account that has none yet.
 * - New password: offered after an emailed sign-in to an account that already
 *   has one, which is the forgot-password path. This one can be dismissed.
 */
export function Onboarding() {
  const { user, login, resetOffer, dismissResetOffer, holdWelcome, welcomeShare, requestWelcome } = useAuth();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  // Off until the player ticks it: a pre-ticked box is not valid consent in the EU.
  const [updates, setUpdates] = useState(false);
  const complete = trpc.profile.completeOnboarding.useMutation();
  const setNew = trpc.profile.setPassword.useMutation();
  const spells = trpc.spells.mySpells.useQuery(undefined, { enabled: !!user && !user.onboarded });

  if (!user) return null;
  const welcomeDue = welcomeShare !== null || ((spells.data?.length ?? 0) > 0 && !holdWelcome);
  const mode = !user.onboarded ? (welcomeDue ? "welcome" : null) : !user.hasPassword ? "password" : resetOffer ? "reset" : null;
  if (!mode) return null;

  // A player can set a password in their profile before the welcome appears.
  const askPassword = mode !== "welcome" || !user.hasPassword;
  const askName = mode === "welcome" && !user.nameChosen;
  const nameRequired = askName && welcomeShare !== null;
  const busy = complete.isPending || setNew.isPending;
  const mismatch = again.length > 0 && again !== password;
  const passwordOk = password.length >= 8 && again === password;
  const nameOk = name.trim().length >= 3 || (name.trim().length === 0 && !nameRequired);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (mode === "welcome") {
        login(await complete.mutateAsync({ name: askName ? name.trim() || undefined : undefined, password: askPassword ? password : undefined, updatesOptIn: updates }));
        if (welcomeShare) {
          // Browsers only open a share from a fresh tap, and saving can outlast the one that opened this dialog.
          toast.success("You are ready to share", { action: { label: "Share", onClick: welcomeShare }, duration: 15000 });
          requestWelcome(null);
        }
      } else {
        login(await setNew.mutateAsync({ password }));
        if (mode === "reset") {
          dismissResetOffer();
          toast.success("Password changed");
        }
      }
      setPassword("");
      setAgain("");
    } catch (error: any) {
      toast.error(error?.message ?? "Could not save that");
    }
  };

  const copy = {
    welcome: {
      title: "Welcome to Arcanis",
      description: nameRequired
        ? askPassword
          ? "Your spell will be shared under your mage's name. Choose a password too, so you can return without waiting for an email."
          : "Your spell will be shared under your mage's name."
        : askPassword
          ? "Your first spell is yours. Choose a password, so you can return without waiting for an email."
          : askName
            ? "Your first spell is yours. Choose a name for your mage, if you like."
            : "Your first spell is yours.",
      action: "Enter Arcanis",
    },
    password: {
      title: "Choose a password",
      description: "Arcanis now opens with a password, so you can return without waiting for an email.",
      action: "Save password",
    },
    reset: {
      title: "Set a new password?",
      description: "You came in with an emailed code. If you forgot your password, choose a new one now.",
      action: "Save new password",
    },
  }[mode];

  return (
    <Dialog open onOpenChange={(open) => !open && mode === "reset" && dismissResetOffer()}>
      <DialogContent
        className="max-w-md"
        showCloseButton={mode === "reset"}
        onEscapeKeyDown={(e) => mode !== "reset" && e.preventDefault()}
        onPointerDownOutside={(e) => mode !== "reset" && e.preventDefault()}
        onInteractOutside={(e) => mode !== "reset" && e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl">{copy.title}</DialogTitle>
          <DialogDescription>{copy.description}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          {askName && (
            <div className="space-y-1.5">
              <Label htmlFor="onb-name">
                Name your mage {!nameRequired && <span className="font-normal text-muted-foreground">(optional)</span>}
              </Label>
              <Input id="onb-name" autoFocus required={nameRequired} minLength={nameRequired ? 3 : undefined} maxLength={24} placeholder="Ember of the Vale" value={name} onChange={(e) => setName(e.target.value)} />
              <p className="text-[11px] text-muted-foreground">Shown on your spells and reviews. You can change it later.</p>
            </div>
          )}
          {askPassword && (
          <>
          <div className="space-y-1.5">
            <Label htmlFor="onb-password">{mode === "reset" ? "New password" : "Password"}</Label>
            <PasswordInput
              id="onb-password"
              autoComplete="new-password"
              autoFocus={!askName}
              required
              minLength={8}
              maxLength={72}
              placeholder="At least 8 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {mode !== "reset" && <p className="text-[11px] text-muted-foreground">If you ever forget it, an emailed code lets you choose a new one.</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="onb-password-again">Retype password</Label>
            <PasswordInput
              id="onb-password-again"
              autoComplete="new-password"
              required
              maxLength={72}
              aria-invalid={mismatch}
              value={again}
              onChange={(e) => setAgain(e.target.value)}
            />
            {mismatch && <p className="text-[11px] text-destructive">The two passwords do not match.</p>}
          </div>
          </>
          )}
          {mode === "welcome" && (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={updates} onChange={(e) => setUpdates(e.target.checked)} />
              <span>
                Email me Arcanis updates
                <span className="block text-[11px] text-muted-foreground">New features like battles, and nothing else. Unsubscribe any time in your profile.</span>
              </span>
            </label>
          )}
          <div className="flex gap-2">
            {mode === "reset" && (
              <Button type="button" variant="ghost" className="flex-1" disabled={busy} onClick={dismissResetOffer}>
                Keep my current one
              </Button>
            )}
            <Button type="submit" className="flex-1" disabled={busy || (askPassword && !passwordOk) || !nameOk}>
              {copy.action}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
