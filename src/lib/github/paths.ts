/** What a changed path says about the change, whatever its contents. */
export const PATH = {
  migration: /(^|\/)(migrations?|migrate|alembic|flyway|liquibase)\/|\.sql$/i,
  test: /(^|\/)(tests?|__tests__|specs?|e2e|fixtures)\/|[._-](test|spec)\.[^/]+$|(^|\/)test_[^/]+\.py$/i,
  docs: /\.(md|mdx|rst|adoc)$|(^|\/)docs\/|(^|\/)(license|notice)(\.(md|txt))?$/i,
  ci: /^\.github\/workflows\/|^\.gitlab-ci\.yml$|^\.circleci\/|(^|\/)jenkinsfile$|^action\.ya?ml$/i,
  infra: /(^|\/)(dockerfile|docker-compose[^/]*\.ya?ml)$|(^|\/)(helm|k8s|kubernetes|terraform)\/|\.tf$/i,
  dependency:
    /(^|\/)(package(-lock)?\.json|yarn\.lock|pnpm-lock\.yaml|go\.(mod|sum)|cargo\.(toml|lock)|requirements[^/]*\.txt|poetry\.lock|pyproject\.toml|gemfile(\.lock)?|composer\.(json|lock))$/i,
  auth: /(^|[/_.-])(auth(?!or)|login|session|oauth|jwt|crypto|password)/i,
  payment: /(^|[/_.-])(payment|billing|stripe|checkout|invoice|refund)/i,
};
