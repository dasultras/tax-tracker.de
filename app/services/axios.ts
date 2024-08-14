import axios from "axios";

const instance = axios.create({
  baseURL: "http://pc.lokal:5212/",
  timeout: 5000,
});

export default instance;
