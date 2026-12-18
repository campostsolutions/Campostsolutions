/* Shared Stage 1 commercial scope wording and validation. */
const CpsScope = (() => {
  const FORM_VERSION = "CPS Customer Portal v5.2";
  const POLICY = "Your quotation will be based on the requirements in this questionnaire and any additional requirements agreed in writing. Additional functionality, machine options or programming requirements identified after quotation acceptance may require an additional quotation and revised delivery timescales. Corrections to functionality within the agreed scope remain covered by the applicable support and warranty terms.";
  const ATTENDANCE = "Onsite attendance is not included in standard post processor or simulation pricing. Where onsite commissioning is required, labour, return travel and any agreed accommodation will be quoted separately.";
  const modes = {
    remote: "Remote commissioning and support (standard)",
    onsite: "Onsite commissioning (additional charge, subject to agreement)",
    discuss: "Discuss commissioning requirements"
  };
  const answers = {
    yes: "All required functionality has been included",
    no: "Additional requirements not covered",
    unsure: "Technical clarification required"
  };
  function modeLabel(data) {
    return Object.hasOwn(modes, data?.commissioning_mode) ? modes[data.commissioning_mode] : "Not recorded – confirm with customer";
  }
  function confirmationLabel(data) {
    if (!Object.hasOwn(answers, data?.scope_requirements_complete)) return "Not recorded – confirm with customer";
    if (data.scope_requirements_complete === "yes" && data.scope_acknowledged !== "yes") return "Requirements listed; scope acknowledgement missing";
    return answers[data.scope_requirements_complete];
  }
  function validationError(data) {
    if (!Object.hasOwn(modes, data?.commissioning_mode)) return "Please select your commissioning requirements.";
    if (data.commissioning_mode === "onsite" && !String(data.commissioning_site || "").trim()) return "Please enter the onsite commissioning address and postcode.";
    if (data.scope_requirements_complete !== "yes") return "Please confirm that all required functionality is captured. If not, save your draft and contact CPS Support before submitting.";
    if (data.scope_acknowledged !== "yes") return "Please acknowledge the development scope before submitting.";
    return "";
  }
  function submissionRecorded(data) {
    return !validationError(data) && Boolean(data?._meta?.scope_confirmed_at);
  }
  function quoteText(project) {
    const data = project.stage1_data || {};
    const lines = [
      "Scope reference: " + (project.reference || "Not assigned"),
      "Questionnaire version: " + (data._meta?.form_version || "Not recorded"),
      "Submitted: " + (project.stage1_submitted_at || "Not recorded"),
      "Deliverable: " + (data.project_scope || project.deliverable || "To be agreed"),
      "Commissioning: " + modeLabel(data),
      "Customer scope confirmation: " + confirmationLabel(data)
    ];
    if (data.commissioning_mode === "onsite") lines.push("Site: " + (data.commissioning_site || "To be agreed"), "Onsite days, return mileage and accommodation to be agreed and priced separately before acceptance.");
    if (data.commissioning_mode === "discuss") lines.push("Commissioning requirements and any additional charges must be agreed before acceptance.");
    if (!submissionRecorded(data)) lines.push("Confirm outstanding scope requirements with the customer in writing before quoting.");
    lines.push("", data._meta?.scope_policy || POLICY, data._meta?.commissioning_policy || ATTENDANCE);
    return lines.join("\n");
  }
  return Object.freeze({FORM_VERSION, POLICY, ATTENDANCE, modeLabel, confirmationLabel, validationError, submissionRecorded, quoteText});
})();
