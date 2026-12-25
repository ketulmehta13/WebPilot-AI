import next from "eslint-config-next/core-web-vitals";

const config = [...next, { ignores: ["test-results/**", ".next/**", "python-agent/**", "components/ui/**"] }];
export default config;
