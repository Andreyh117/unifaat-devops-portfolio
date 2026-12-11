// Conventional Commits (https://www.conventionalcommits.org) — usado local e no CI (commitlint.yml)
module.exports = {
  extends: ['@commitlint/config-conventional'],
  rules: {
    // Mensagens em português costumam começar com maiúscula em nomes próprios (ECR, Terraform)
    'subject-case': [0],
    // Corpo pode conter listas longas e URLs
    'body-max-line-length': [0],
    'footer-max-line-length': [0]
  }
};
