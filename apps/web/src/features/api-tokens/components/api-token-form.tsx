import {
  type ApiTokenLifetimeInDays,
  type ApiTokenPermission,
  apiTokenLifetimesInDays,
  apiTokenNameMaximumLength,
  apiTokenPermissions,
  defaultApiTokenLifetimeInDays,
  defaultApiTokenPermission,
} from "@openmonetis/domain/api-tokens";
import {
  CreateApiTokenInputSchema,
  type CreatedApiTokenOutput,
} from "@openmonetis/validators/api-tokens";
import { useForm } from "@tanstack/react-form";
import { useId } from "react";
import { MobileFormState } from "@/components/forms/mobile-form-state";
import { MobileSelect as Select } from "@/components/forms/mobile-select";
import { MobileSelectContent as SelectContent } from "@/components/forms/mobile-select-content";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { showInvalidFormToast } from "@/lib/form-feedback";
import { toast } from "@/lib/toast";
import type { useCreateApiTokenMutation } from "../api-tokens.mutations";
import {
  apiTokenLifetimeLabels,
  apiTokenPermissionDescriptions,
  apiTokenPermissionLabels,
  getCreateApiTokenErrorMessage,
} from "../api-tokens.presentation";

const invalidNameMessage = `Informe um nome com até ${apiTokenNameMaximumLength} caracteres.`;

type ApiTokenFormValues = {
  name: string;
  permission: ApiTokenPermission;
  lifetimeInDays: ApiTokenLifetimeInDays;
};

const defaultValues: ApiTokenFormValues = {
  name: "",
  permission: defaultApiTokenPermission,
  lifetimeInDays: defaultApiTokenLifetimeInDays,
};

export function ApiTokenForm({
  createMutation,
  onCancel,
  onCreated,
}: {
  createMutation: ReturnType<typeof useCreateApiTokenMutation>;
  onCancel: () => void;
  onCreated: (token: CreatedApiTokenOutput) => void;
}) {
  const id = useId();
  const form = useForm({
    defaultValues,
    onSubmitInvalid: showInvalidFormToast,
    validators: {
      onSubmit: ({ value }) =>
        CreateApiTokenInputSchema.safeParse(value).success
          ? undefined
          : { fields: { name: invalidNameMessage } },
    },
    onSubmit: async ({ value }) => {
      try {
        const created = await createMutation.mutateAsync(CreateApiTokenInputSchema.parse(value));
        onCreated(created);
        toast.success("Token criado");
      } catch (error) {
        toast.error(getCreateApiTokenErrorMessage(error));
      }
    },
  });

  return (
    <form
      className="grid gap-5"
      data-mobile-page-form
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.Subscribe
        selector={(state) => ({
          isDirty: !state.isDefaultValue,
          isSubmitting: state.isSubmitting,
        })}
      >
        {(state) => <MobileFormState {...state} />}
      </form.Subscribe>
      <form.Field name="name">
        {(field) => {
          const invalid = field.state.meta.errors.length > 0;
          return (
            <div className="grid gap-2">
              <Label htmlFor={`${id}-name`}>Nome do token</Label>
              <Input
                aria-describedby={invalid ? `${id}-name-error` : undefined}
                aria-invalid={invalid}
                autoComplete="off"
                disabled={createMutation.isPending}
                id={`${id}-name`}
                maxLength={apiTokenNameMaximumLength}
                onBlur={field.handleBlur}
                onChange={(event) => field.handleChange(event.target.value)}
                placeholder="Ex.: Agente de IA"
                value={field.state.value}
              />
              {invalid ? (
                <p className="text-destructive text-sm" id={`${id}-name-error`} role="alert">
                  {invalidNameMessage}
                </p>
              ) : null}
            </div>
          );
        }}
      </form.Field>
      <form.Field name="permission">
        {(field) => (
          <fieldset>
            <legend className="mb-2 font-medium text-sm">Permissão</legend>
            <RadioGroup
              className="grid gap-2"
              disabled={createMutation.isPending}
              onValueChange={(value: ApiTokenPermission) => field.handleChange(value)}
              value={field.state.value}
            >
              {apiTokenPermissions.map((permission) => (
                <Label
                  className="flex cursor-pointer items-start gap-3 rounded-lg border border-input bg-field p-3 transition-colors hover:border-input-hover has-data-checked:border-brand-strong has-data-checked:bg-accent"
                  htmlFor={`${id}-permission-${permission}`}
                  key={permission}
                >
                  <RadioGroupItem
                    className="mt-0.5"
                    id={`${id}-permission-${permission}`}
                    value={permission}
                  />
                  <span className="grid gap-0.5">
                    <span className="font-medium text-sm">
                      {apiTokenPermissionLabels[permission]}
                    </span>
                    <span className="font-normal text-muted-foreground text-xs">
                      {apiTokenPermissionDescriptions[permission]}
                    </span>
                  </span>
                </Label>
              ))}
            </RadioGroup>
          </fieldset>
        )}
      </form.Field>
      <form.Field name="lifetimeInDays">
        {(field) => (
          <div className="grid gap-2">
            <Label htmlFor={`${id}-lifetime`}>Validade</Label>
            <Select
              disabled={createMutation.isPending}
              onValueChange={(value) => {
                if (value) field.handleChange(value);
              }}
              value={field.state.value}
            >
              <SelectTrigger className="w-full" id={`${id}-lifetime`}>
                <SelectValue>{apiTokenLifetimeLabels[field.state.value]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {apiTokenLifetimesInDays.map((lifetime) => (
                  <SelectItem key={lifetime} value={lifetime}>
                    {apiTokenLifetimeLabels[lifetime]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </form.Field>
      <DialogFooter>
        <Button
          data-mobile-cancel
          disabled={createMutation.isPending}
          onClick={onCancel}
          type="button"
          variant="outline"
        >
          Cancelar
        </Button>
        <form.Subscribe selector={(state) => [state.canSubmit, state.isSubmitting]}>
          {([canSubmit, isSubmitting]) => (
            <Button disabled={!canSubmit || isSubmitting} type="submit">
              {isSubmitting ? "Criando…" : "Criar token"}
            </Button>
          )}
        </form.Subscribe>
      </DialogFooter>
    </form>
  );
}
