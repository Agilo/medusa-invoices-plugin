import { Checkbox, Input, Label, RadioGroup, Select, Text, Textarea } from "@medusajs/ui";
import { useId } from "react";
import type {
  InvoiceDocumentFieldValue,
  InvoiceDocumentTemplateField,
} from "../../types/invoice-document";
import type {
  CustomInvoiceTemplateSettings,
  InvoiceTemplateCatalogEntry,
} from "../../types/invoice-settings";
import TiptapEditor from "./TiptapEditor";

function CustomInvoiceField({
  name,
  field,
  value,
  onChange,
}: {
  name: string;
  field: InvoiceDocumentTemplateField;
  value: InvoiceDocumentFieldValue | undefined;
  onChange: (value: InvoiceDocumentFieldValue | undefined) => void;
}) {
  const id = useId();
  const labelId = `${id}-label`;
  const descriptionId = field.description ? `${id}-description` : undefined;
  const label = field.label ?? name;
  const stringValue = typeof value === "string" ? value : "";
  const attributes = { id, "aria-labelledby": labelId, "aria-describedby": descriptionId };
  let control;

  switch (field.type) {
    case "textarea":
      control = (
        <Textarea
          {...attributes}
          value={stringValue}
          required={field.required}
          onChange={(event) => onChange(event.target.value)}
        />
      );
      break;
    case "rich_text":
      control = (
        <TiptapEditor
          initialContent={typeof value === "object" ? value : null}
          onChange={onChange}
          ariaLabelledBy={labelId}
          ariaDescribedBy={descriptionId}
        />
      );
      break;
    case "select":
      control = (
        <Select value={stringValue} onValueChange={onChange} required={field.required}>
          <Select.Trigger {...attributes}>
            <Select.Value placeholder="Select an option" />
          </Select.Trigger>
          <Select.Content>
            {field.options.map((option) => (
              <Select.Item key={option.value} value={option.value}>
                {option.label}
              </Select.Item>
            ))}
          </Select.Content>
        </Select>
      );
      break;
    case "radio":
      control = (
        <RadioGroup
          {...attributes}
          value={stringValue}
          onValueChange={onChange}
          required={field.required}
        >
          {field.options.map((option, index) => (
            <div key={option.value} className="flex items-center gap-2">
              <RadioGroup.Item id={`${id}-${index}`} value={option.value} />
              <Label htmlFor={`${id}-${index}`}>{option.label}</Label>
            </div>
          ))}
        </RadioGroup>
      );
      break;
    case "checkbox":
    case "boolean":
      return (
        <div>
          <div className="flex items-center gap-2">
            <Checkbox
              {...attributes}
              checked={value === true}
              onCheckedChange={(checked) => onChange(checked === true)}
            />
            <Label id={labelId} htmlFor={id}>
              {label}
            </Label>
          </div>
          {field.description && (
            <Text id={descriptionId} size="small" className="text-ui-fg-subtle">
              {field.description}
            </Text>
          )}
        </div>
      );
    case "number":
      control = (
        <Input
          {...attributes}
          type="number"
          step="any"
          defaultValue={typeof value === "number" ? value : ""}
          required={field.required}
          onChange={(event) => {
            const number = event.target.valueAsNumber;
            onChange(Number.isFinite(number) ? number : undefined);
          }}
        />
      );
      break;
    case "text":
    case "string":
      control = (
        <Input
          {...attributes}
          value={stringValue}
          required={field.required}
          onChange={(event) => onChange(event.target.value)}
        />
      );
      break;
  }

  return (
    <div className="flex flex-col gap-y-1">
      <Label
        id={labelId}
        htmlFor={field.type === "rich_text" || field.type === "radio" ? undefined : id}
      >
        {label}
        {field.required && " (required)"}
      </Label>
      {field.description && (
        <Text id={descriptionId} size="small" className="text-ui-fg-subtle">
          {field.description}
        </Text>
      )}
      {control}
      {!field.required && (field.type === "select" || field.type === "radio") && stringValue && (
        <button
          type="button"
          className="text-ui-fg-interactive txt-small self-start"
          onClick={() => onChange(undefined)}
        >
          Clear {label}
        </button>
      )}
    </div>
  );
}

export default function CustomInvoiceTemplateFields({
  template,
  settings,
  onChange,
}: {
  template: InvoiceTemplateCatalogEntry;
  settings: CustomInvoiceTemplateSettings;
  onChange: (name: string, value: InvoiceDocumentFieldValue | undefined) => void;
}) {
  return (
    <div className="flex flex-col gap-y-4 px-6 py-4">
      {Object.entries(template.fields).map(([name, field]) => (
        <CustomInvoiceField
          key={name}
          name={name}
          field={field}
          value={settings.fields[name]}
          onChange={(value) => onChange(name, value)}
        />
      ))}
    </div>
  );
}
